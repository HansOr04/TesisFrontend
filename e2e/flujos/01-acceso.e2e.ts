import type { Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { io } from "socket.io-client";
import {
  obtenerToken,
  pedir,
  Proyecto,
  superadmin,
  unico,
  type Respuesta,
} from "../apoyo/api";
import { emisorDeGoogle } from "../apoyo/google";
import { editarPrimerKpi } from "../apoyo/plantillas";
import {
  adjuntar,
  campo,
  delNavegador,
  entrar,
  expect,
  ficha,
  filaKpi,
  llamada,
  llenarIngreso,
  marcarYCapturar,
  test,
} from "../apoyo/base";

const COOKIE = "assessment_refresh";

const huella = (valor: string) =>
  createHash("sha256").update(valor).digest("hex").slice(0, 12);

const renovarCon = async (valor: string): Promise<Respuesta> => {
  const r = await fetch("http://localhost:3200/auth/refresh", {
    method: "POST",
    headers: { Cookie: `${COOKIE}=${valor}` },
  });
  return { status: r.status, body: await r.json().catch(() => undefined) };
};

const usuarioVisible = (page: Page) =>
  page.getByTitle("Salir").locator("xpath=..");

test.describe("HU-14 Iniciar sesión con correo y contraseña", () => {
  test("CP-14.1 Inicio de sesión correcto", async ({
    page,
    context,
    evaluador,
  }, info) => {
    await page.goto("/login");
    await page.getByLabel("Correo").fill(evaluador.email);
    await page.getByLabel("Contraseña").fill(evaluador.clave);
    await marcarYCapturar(info, page, "1. Correo y contraseña válidos");
    const ingreso = page.waitForResponse((r) =>
      r.url().endsWith("/auth/login")
    );
    await page.getByRole("button", { name: "Ingresar" }).click();
    const respuesta = await ingreso;
    expect(respuesta.status()).toBe(200);
    const { accessToken } = await respuesta.json();
    const carga = JSON.parse(
      Buffer.from(accessToken.split(".")[1], "base64url").toString()
    );
    expect(carga.exp - carga.iat).toBe(24 * 60 * 60);
    await expect(
      page.getByRole("heading", { name: "Organizaciones", exact: true })
    ).toBeVisible();
    const cookie = (await context.cookies()).find((c) => c.name === COOKIE);
    const dias = (cookie!.expires - Date.now() / 1000) / 86_400;
    expect(cookie!.httpOnly).toBe(true);
    expect(cookie!.path).toBe("/api/auth");
    expect(dias).toBeGreaterThan(6.9);
    expect(dias).toBeLessThanOrEqual(7.01);
    await marcarYCapturar(
      info,
      page,
      "2. Entra y se ve su usuario",
      usuarioVisible(page)
    );
    await ficha(info, page, "Vigencia del acceso y cookie de renovación", {
      columnas: ["Dato", "Esperado", "Obtenido"],
      filas: [
        ["Respuesta del ingreso", "200", respuesta.status()],
        [
          "Vigencia del token de acceso",
          "24 horas",
          `${(carga.exp - carga.iat) / 3600} horas`,
        ],
        [
          "Vigencia de la cookie de renovación",
          "7 días",
          `${dias.toFixed(2)} días`,
        ],
        ["Cookie HttpOnly", "sí", cookie!.httpOnly ? "sí" : "no"],
        [
          "Ruta de la cookie",
          "/auth, que en el navegador va detrás de /api",
          cookie!.path,
        ],
      ],
    });
    await adjuntar(info, "cookie", {
      httpOnly: cookie!.httpOnly,
      path: cookie!.path,
      dias: Number(dias.toFixed(2)),
      vigenciaTokenHoras: (carga.exp - carga.iat) / 3600,
    });
  });

  test("CP-14.2 Credenciales inválidas", async ({
    page,
    context,
    evaluador,
  }, info) => {
    const ingreso = page.waitForResponse((r) =>
      r.url().endsWith("/auth/login")
    );
    await llenarIngreso(page, evaluador.email, "clave-equivocada");
    const rechazo = await ingreso;
    expect(rechazo.status()).toBe(401);
    const respuesta = await delNavegador(
      "Ingreso con la contraseña incorrecta",
      rechazo
    );
    await expect(page.getByText("Credenciales inválidas")).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "Mensaje «Credenciales inválidas»",
      page.getByText("Credenciales inválidas")
    );
    await expect(page).toHaveURL(/\/login/);
    expect((await context.cookies()).some((c) => c.name === COOKIE)).toBe(
      false
    );
    await ficha(info, page, "El servidor responde 401 y no crea la sesión", {
      llamadas: [respuesta],
      nota: "El navegador no recibió ninguna cookie de sesión.",
    });
  });

  test("CP-14.3 Cuenta inactiva", async ({
    page,
    proyecto,
    evaluador,
  }, info) => {
    await proyecto.pedir("PATCH", `/users/${evaluador.id}`, {
      isActive: false,
    });
    const ingreso = page.waitForResponse((r) =>
      r.url().endsWith("/auth/login")
    );
    await llenarIngreso(page, evaluador.email, evaluador.clave);
    const rechazo = await ingreso;
    expect(rechazo.status()).toBe(401);
    const respuesta = await delNavegador(
      "La persona desactivada ingresa con su contraseña correcta",
      rechazo
    );
    await expect(page).toHaveURL(/\/login/);
    await marcarYCapturar(
      info,
      page,
      "La cuenta inactiva no puede entrar",
      page.getByText("Credenciales inválidas")
    );
    const usuarios = await proyecto.pedir("GET", "/users");
    const { isActive } = usuarios.body.find(
      (u: { id: string }) => u.id === evaluador.id
    );
    expect(isActive).toBe(false);
    await ficha(info, page, "El servidor responde 401", {
      llamadas: [respuesta],
      nota: "En el listado de usuarios del proyecto la cuenta figura como inactiva.",
    });
  });
});

test.describe("HU-15 Renovar la sesión con un token rotatorio", () => {
  test("CP-15.1 La renovación rota el token", async ({
    page,
    context,
    evaluador,
  }, info) => {
    test.setTimeout(90_000);
    await entrar(page, evaluador);
    const leer = async () =>
      (await context.cookies()).find((c) => c.name === COOKIE)!.value;
    const anterior = await leer();
    const renovar = page.waitForResponse((r) => r.url().includes("/refresh"));
    await page.reload();
    const r = await renovar;
    expect(r.status()).toBe(200);
    const renovacion = await delNavegador("La aplicación renueva el acceso", r);
    expect(
      (renovacion.recibe as { accessToken: string }).accessToken
    ).toBeTruthy();
    await expect(page.getByTitle("Salir")).toBeVisible();
    const nuevo = await leer();
    expect(nuevo).not.toBe(anterior);
    await marcarYCapturar(
      info,
      page,
      "La sesión sigue abierta después de renovar",
      usuarioVisible(page)
    );
    await page.waitForTimeout(31_000);
    const conElAnterior = await renovarCon(anterior);
    expect(conElAnterior.status).toBe(401);
    await ficha(
      info,
      page,
      "El token de renovación cambia y el anterior deja de servir",
      {
        llamadas: [
          renovacion,
          llamada(
            "Alguien presenta el token anterior, pasados los 30 segundos de gracia",
            "POST /auth/refresh",
            conElAnterior
          ),
        ],
        columnas: ["Cookie de renovación", "Huella del valor"],
        filas: [
          ["Antes de renovar", huella(anterior)],
          ["Después de renovar", huella(nuevo)],
        ],
      }
    );
  });

  test("CP-15.2 Reutilizar un token revoca toda la familia", async ({
    page,
    context,
    evaluador,
  }, info) => {
    test.setTimeout(90_000);
    await entrar(page, evaluador);
    const vieja = (await context.cookies()).find((c) => c.name === COOKIE)!;
    await page.reload();
    await expect(page.getByTitle("Salir")).toBeVisible();
    await page.waitForTimeout(31_000);
    const vigente = (await context.cookies()).find((c) => c.name === COOKIE)!;
    const reuso = await renovarCon(vieja.value);
    expect(reuso.status).toBe(401);
    const renovar = page.waitForResponse((r) => r.url().includes("/refresh"));
    await page.reload();
    const familia = await renovar;
    expect(familia.status()).toBe(401);
    const segunda = await delNavegador(
      `2. La aplicación usa el token vigente de la misma familia (huella ${huella(vigente.value)})`,
      familia
    );
    await expect(page).toHaveURL(/\/login/);
    await ficha(info, page, "Reutilizar un token cierra toda la familia", {
      llamadas: [
        llamada(
          `1. Alguien presenta el token ya usado (huella ${huella(vieja.value)})`,
          "POST /auth/refresh",
          reuso
        ),
        segunda,
      ],
    });
    await marcarYCapturar(
      info,
      page,
      "La aplicación vuelve a pedir el ingreso"
    );
  });

  test("CP-15.3 Cerrar sesión revoca el token", async ({
    page,
    context,
    evaluador,
  }, info) => {
    await entrar(page, evaluador);
    const cookie = (await context.cookies()).find((c) => c.name === COOKIE)!;
    await marcarYCapturar(
      info,
      page,
      "1. Sesión abierta, con el botón Salir",
      usuarioVisible(page)
    );
    const salida = page.waitForResponse((r) => r.url().includes("/logout"));
    await page.getByTitle("Salir").click();
    const cierre = await delNavegador("Cierra sesión", await salida);
    await expect(page).toHaveURL(/\/login/);
    expect((await context.cookies()).some((c) => c.name === COOKIE)).toBe(
      false
    );
    const reuso = await renovarCon(cookie.value);
    expect(reuso.status).toBe(401);
    await marcarYCapturar(info, page, "2. Vuelve al ingreso");
    await ficha(info, page, "El token queda revocado y la cookie se borra", {
      llamadas: [
        cierre,
        llamada(
          "Alguien presenta el token de la sesión cerrada",
          "POST /auth/refresh",
          reuso
        ),
      ],
      nota: "Después de salir, el navegador ya no tiene la cookie de renovación.",
    });
  });
});

test.describe("HU-25 Reanudar una sesión vencida sin perder datos", () => {
  test("CP-25.1 · CP-25.2 · CP-25.3 La ventana de contraseña conserva lo escrito", async ({
    page,
    context,
    evaluador,
  }, info) => {
    await entrar(page, evaluador, "/assessments/new");
    await page
      .getByRole("radio", { name: "Organización", exact: true })
      .click();
    await page.getByRole("button", { name: "Siguiente" }).click();
    await campo(page, "Nombre de la organización").fill("Cooperativa a medias");
    await campo(page, "Nombre Comercial").fill("A medias");

    await context.clearCookies();
    await page.route("**/api/**/assessments/**", (ruta) =>
      ruta.request().headers()["x-vencida"]
        ? ruta.continue()
        : ruta.fulfill({ status: 401, json: { message: "Token vencido" } })
    );
    await page.evaluate(() => {
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    const ventana = page.getByRole("dialog");
    if (!(await ventana.isVisible())) {
      await campo(page, "N° Socios").fill("20");
      await page
        .getByRole("combobox")
        .filter({ hasText: "Selecciona" })
        .click();
      await page.getByRole("option", { name: "Ecuador", exact: true }).click();
      await page.getByRole("button", { name: "Siguiente" }).click();
      await campo(page, "Producto Principal").fill("café");
      await page.getByRole("button", { name: "Siguiente" }).click();
    }
    await expect(ventana.getByLabel("Contraseña")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.mouse.click(5, 5);
    await expect(ventana).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "1. Ventana de sesión vencida, tras pulsar Escape y hacer clic afuera"
    );

    await ventana.getByLabel("Contraseña").fill("clave-equivocada");
    await page.keyboard.press("Enter");
    await expect(ventana.getByText("Credenciales inválidas")).toBeVisible();
    await expect(ventana).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "2. Con una contraseña incorrecta la ventana sigue abierta",
      ventana.getByText("Credenciales inválidas")
    );

    await page.unroute("**/api/**/assessments/**");
    await ventana.getByLabel("Contraseña").fill(evaluador.clave);
    await page.keyboard.press("Enter");
    await expect(ventana).toBeHidden();
    await page.getByRole("button", { name: "Regresar" }).click();
    await expect(campo(page, "Producto Principal")).toHaveValue("café");
    await marcarYCapturar(
      info,
      page,
      "3. Con la contraseña correcta conserva el producto escrito",
      campo(page, "Producto Principal")
    );
    await page.getByRole("button", { name: "Regresar" }).click();
    await expect(campo(page, "Nombre de la organización")).toHaveValue(
      "Cooperativa a medias"
    );
    await marcarYCapturar(
      info,
      page,
      "4. Y conserva el nombre escrito",
      campo(page, "Nombre de la organización")
    );
  });
});

test.describe("HU-71 Mantener la sesión entre pestañas y navegadores", () => {
  test("CP-71.1 Dos pestañas no cierran la sesión", async ({
    page,
    context,
    evaluador,
  }, info) => {
    await entrar(page, evaluador);
    const otra = await context.newPage();
    await otra.goto("/assessments");
    await expect(otra.getByTitle("Salir")).toBeVisible();
    const renovaciones: (string | number)[][] = [];
    for (let vuelta = 0; vuelta < 3; vuelta += 1) {
      const esperar = (p: Page) =>
        p.waitForResponse((r) => r.url().includes("/refresh"));
      const [una, dos] = await Promise.all([
        esperar(page),
        esperar(otra),
        page.reload(),
        otra.reload(),
      ]);
      expect([una.status(), dos.status()]).toEqual([200, 200]);
      renovaciones.push([vuelta + 1, una.status(), dos.status()]);
      await expect(page.getByTitle("Salir")).toBeVisible();
      await expect(otra.getByTitle("Salir")).toBeVisible();
    }
    await ficha(info, page, "Las dos pestañas renuevan a la vez", {
      columnas: ["Vuelta", "Primera pestaña", "Segunda pestaña"],
      filas: renovaciones,
      nota: "200 significa que el servidor aceptó la renovación.",
    });
    await marcarYCapturar(
      info,
      page,
      "Primera pestaña con la sesión abierta",
      usuarioVisible(page)
    );
    await marcarYCapturar(
      info,
      otra,
      "Segunda pestaña con la sesión abierta",
      usuarioVisible(otra)
    );
  });

  test("CP-71.2 La sesión se renueva sin pedir la contraseña con cookie del mismo sitio", async ({
    page,
    context,
    evaluador,
  }, info) => {
    await entrar(page, evaluador);
    const cookie = (await context.cookies()).find((c) => c.name === COOKIE)!;
    expect(cookie.domain).toBe(new URL(page.url()).hostname);
    let vencidas = 0;
    await page.route("**/api/**/assessments/organizational/**", (ruta) => {
      vencidas += 1;
      return vencidas === 1
        ? ruta.fulfill({ status: 401, json: { message: "Token vencido" } })
        : ruta.continue();
    });
    const renovar = page.waitForResponse((r) => r.url().includes("/refresh"));
    await page.getByRole("link", { name: "Herramienta Organizativa" }).click();
    const renovada = await delNavegador(
      "El acceso venció y la aplicación lo renueva sola",
      await renovar
    );
    expect(renovada.estado).toBe(200);
    await expect(
      page.getByRole("heading", { name: "Herramienta Organizativa", level: 1 })
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toBeHidden();
    await marcarYCapturar(
      info,
      page,
      "Sigue trabajando sin que se le pida la contraseña",
      usuarioVisible(page)
    );
    await ficha(
      info,
      page,
      "La cookie es del mismo sitio y la sesión se renueva",
      {
        columnas: ["Dato", "Valor"],
        filas: [
          ["Sitio de la plataforma", new URL(page.url()).hostname],
          ["Sitio de la cookie", cookie.domain],
        ],
        llamadas: [renovada],
        nota: "El vencimiento se simuló con una respuesta 401; no se esperaron 24 horas.",
      }
    );
  });
});

test.describe("HU-17 Controlar los permisos por rol y módulo", () => {
  test("CP-17.1.1 El evaluador puede calificar un indicador", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    const ev = await proyecto.crearEvaluacion("capacity", perfil.id);
    await entrar(page, evaluador, `/assessments/capacity/${ev.id}`);
    const kpi = ev.template.sections[0].indicators[0];
    const r = await proyecto.calificar(
      "capacity",
      ev.id,
      [{ indicador: kpi, nota: 7 }],
      tokenEvaluador
    );
    expect(r.status).toBe(200);
    await page.reload();
    await expect(page.getByText("1 / 30")).toBeVisible();
    await filaKpi(page, kpi.name).getByText(kpi.name, { exact: true }).click();
    await marcarYCapturar(
      info,
      page,
      "El evaluador tiene el KPI calificado con 7",
      filaKpi(page, kpi.name),
      page.getByText("1 / 30")
    );
    await ficha(info, page, "Calificar está permitido para el evaluador", {
      llamadas: [
        llamada(
          "El evaluador califica un KPI",
          "PUT /assessments/capacity/evaluations/…/responses",
          { status: r.status, body: undefined },
          { indicador: kpi.code, nota: 7 }
        ),
      ],
    });
  });

  test("CP-17.1.2 El evaluador no edita la estructura", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    await entrar(page, evaluador, "/assessments/organizational");
    await expect(
      page.getByRole("heading", { name: "Herramienta Organizativa", level: 1 })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Administrar Estructura" })
    ).toHaveCount(0);
    const plantillas = await proyecto.pedir(
      "GET",
      "/assessments/organizational/templates"
    );
    const plantilla = await proyecto.pedir(
      "GET",
      `/assessments/organizational/templates/${plantillas.body[0].id}`
    );
    const r = await proyecto.pedir(
      "PATCH",
      `/assessments/organizational/sections/${plantilla.body.sections[0].id}`,
      { weight: 2 },
      tokenEvaluador
    );
    expect(r.status).toBe(403);
    await ficha(info, page, "El servidor responde 403", {
      llamadas: [
        llamada(
          "El evaluador intenta cambiar el peso de una dimensión",
          "PATCH /assessments/organizational/sections/…",
          r,
          { weight: 2 }
        ),
      ],
    });
    await page.goto("/assessments/organizational/admin");
    await expect(page.getByText(/Solo un administrador/)).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "La pantalla de estructura avisa que no tiene permiso",
      page.getByText(/Solo un administrador/)
    );
  });

  test("CP-17.1.3 El evaluador no elimina una organización evaluada", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    await proyecto.evaluacionCompletada("capacity", perfil.id);
    const r = await proyecto.pedir(
      "DELETE",
      `/assessments/profiles/${perfil.id}`,
      undefined,
      tokenEvaluador
    );
    expect(r.status).toBe(403);
    await entrar(page, evaluador);
    await expect(page.getByText(perfil.name)).toBeVisible();
    await expect(page.getByRole("button", { name: /Eliminar/ })).toHaveCount(0);
    await ficha(info, page, "El servidor responde 403", {
      llamadas: [
        llamada(
          "El evaluador intenta eliminar su organización ya evaluada",
          "DELETE /assessments/profiles/…",
          r
        ),
      ],
    });
    await marcarYCapturar(
      info,
      page,
      "La organización sigue ahí y no hay botón para eliminarla",
      page.getByRole("row").filter({ hasText: perfil.name })
    );
  });

  test("CP-17.1.4 El evaluador no consulta la auditoría", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const r = await proyecto.pedir(
      "GET",
      "/activity-logs",
      undefined,
      tokenEvaluador
    );
    expect(r.status).toBe(403);
    const admin = await proyecto.pedir("GET", "/activity-logs?limit=1");
    expect(admin.status).toBe(200);
    await ficha(info, page, "Solo el administrador consulta la auditoría", {
      llamadas: [
        llamada("El evaluador la pide", "GET /activity-logs", r),
        llamada(
          "El administrador la pide, para comparar",
          "GET /activity-logs",
          {
            status: admin.status,
            body: undefined,
          }
        ),
      ],
    });
    await entrar(page, evaluador);
    await expect(
      page.getByRole("link", { name: "Usuarios y permisos" })
    ).toHaveCount(0);
  });

  test("CP-17.1.5 El administrador edita la estructura", async ({
    page,
    tokenSuperadmin,
  }, info) => {
    const p = await Proyecto.crear(tokenSuperadmin, "estructura");
    await entrar(page, p.admin, "/assessments/capacity");
    await page.getByRole("button", { name: "Administrar Estructura" }).click();
    await expect(page.getByText("Administración de Estructura")).toBeVisible();
    const edicion = page.waitForResponse(
      (r) =>
        r.url().includes("/indicators/") && r.request().method() === "PATCH"
    );
    const d = await editarPrimerKpi(page, "3", (ventana) =>
      marcarYCapturar(
        info,
        page,
        "1. El administrador cambia el peso de un KPI",
        ventana
      )
    );
    const r = await edicion;
    expect(r.status()).toBe(200);
    const respuesta = await delNavegador("El administrador guarda", r);
    await expect(d).toBeHidden();
    const peso = page.getByText("Peso: 3").first();
    await expect(peso).toBeVisible();
    await marcarYCapturar(info, page, "2. El cambio queda guardado", peso);
    await ficha(info, page, "El servidor lo permite", {
      llamadas: [respuesta],
    });
  });
});

test.describe("HU-18 Limitar el acceso al proyecto y a las organizaciones asignadas", () => {
  test("CP-18.1 El evaluador solo ve sus organizaciones", async ({
    page,
    browser,
    tokenSuperadmin,
  }, info) => {
    const p = await Proyecto.crear(tokenSuperadmin, "asignadas");
    const evaluador = await p.crearUsuario();
    const perfiles = [];
    for (let i = 0; i < 5; i += 1) perfiles.push(await p.crearPerfil());
    for (const { id } of perfiles.slice(0, 2)) {
      const r = await p.pedir("PATCH", `/assessments/profiles/${id}`, {
        evaluatorId: evaluador.id,
      });
      expect(r.status).toBe(200);
    }
    const contexto = await browser.newContext({
      baseURL: "http://localhost:5273",
    });
    const delAdmin = await contexto.newPage();
    await entrar(delAdmin, p.admin);
    const todas = delAdmin.getByRole("table").locator("tbody tr");
    await expect(todas).toHaveCount(5);
    await marcarYCapturar(
      info,
      delAdmin,
      "1. El administrador ve las cinco del proyecto",
      todas
    );
    await entrar(page, evaluador);
    const suyas = page.getByRole("table").locator("tbody tr");
    await expect(suyas).toHaveCount(2);
    for (const { name } of perfiles.slice(0, 2)) {
      await expect(page.getByText(name)).toBeVisible();
    }
    for (const { name } of perfiles.slice(2)) {
      await expect(page.getByText(name)).toHaveCount(0);
    }
    await marcarYCapturar(
      info,
      page,
      "2. El evaluador solo ve las dos que tiene asignadas",
      suyas
    );
  });

  test("CP-18.2 Nadie entra a un proyecto del que no es miembro", async ({
    page,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const rechazos: (string | number)[][] = [];
    for (const ruta of [
      "/demo/assessments/profiles",
      "/demo/assessments/dashboard",
      "/demo/assessments/risk/evaluations",
      "/demo/users",
    ]) {
      const r = await pedir("GET", ruta, { token: tokenEvaluador });
      expect(r.status).toBe(403);
      rechazos.push([`GET ${ruta}`, r.status, r.body.message]);
    }
    await ficha(
      info,
      page,
      "El proyecto «demo» rechaza a quien no es miembro",
      {
        columnas: ["Petición", "Respuesta", "Mensaje del servidor"],
        filas: rechazos,
      }
    );
    await entrar(page, evaluador);
    await expect(page.locator("header select option")).not.toContainText([
      "demo",
    ]);
  });
});

test.describe("HU-19 Gestionar proyectos como superadministrador", () => {
  test("CP-19.1 · CP-19.2.1 Un proyecto nuevo queda listo para usarse", async ({
    page,
    browser,
  }, info) => {
    const id = unico("cooperativa-norte");
    const admin = { email: `admin@${id}.local`, clave: unico("Clave") };
    await entrar(page, superadmin, "/assessments/organisations");
    await page.getByRole("button", { name: /Nuevo proyecto/i }).click();
    const d = page.getByRole("dialog");
    await d.locator("#org-name").fill("Cooperativa Norte");
    await d.locator("#org-id").fill(id);
    await d.getByRole("button", { name: /nuev/i }).click();
    await d.locator("#org-admin-email").fill(admin.email);
    await d.locator("#org-admin-name").fill("Administración Norte");
    await d.locator("#org-admin-password").fill(admin.clave);
    await marcarYCapturar(
      info,
      page,
      "1. El superadministrador llena el proyecto y su administrador"
    );
    const creado = page.waitForResponse(
      (r) =>
        r.url().endsWith("/organisations") && r.request().method() === "POST"
    );
    await d
      .getByRole("button", { name: "Crear proyecto", exact: true })
      .click();
    const respuesta = await creado;
    expect(respuesta.status()).toBe(201);
    const cuerpo = await respuesta.json();
    expect(cuerpo.templates).toHaveLength(3);
    await expect(d.getByText("Usuarios de Cooperativa Norte")).toBeVisible();
    await expect(d.getByText(admin.email)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("row").filter({ hasText: id })).toContainText(
      "3/3"
    );
    await marcarYCapturar(
      info,
      page,
      "2. El proyecto aparece con sus tres plantillas (3/3)",
      page.getByRole("row").filter({ hasText: id })
    );

    const contexto = await browser.newContext({
      baseURL: new URL(page.url()).origin,
    });
    const suya = await contexto.newPage();
    await entrar(suya, admin, "/assessments/organizational/admin");
    await expect(suya.getByText("Dimensión 1:")).toBeVisible();
    await marcarYCapturar(
      info,
      suya,
      "3. Su administrador entra y ya tiene la estructura cargada",
      usuarioVisible(suya)
    );
  });

  for (const [codigo, identificador, estado] of [
    ["CP-19.2.2", "Cooperativa Norte", 400],
    ["CP-19.2.3", "assessments", 400],
    ["CP-19.2.4", "demo", 409],
  ] as const) {
    test(`${codigo} El identificador «${identificador}» se rechaza con ${estado}`, async ({
      page,
      tokenSuperadmin,
    }, info) => {
      const cuerpo = { id: identificador, name: "Cooperativa Norte" };
      const r = await pedir("POST", "/organisations", {
        token: tokenSuperadmin,
        cuerpo,
      });
      expect(r.status).toBe(estado);
      await ficha(info, page, `El servidor responde ${estado}`, {
        llamadas: [
          llamada(
            "El superadministrador crea el proyecto",
            "POST /organisations",
            r,
            cuerpo
          ),
        ],
      });
      await entrar(page, superadmin, "/assessments/organisations");
      await page.getByRole("button", { name: /Nuevo proyecto/i }).click();
      const d = page.getByRole("dialog");
      await d.locator("#org-name").fill("Cooperativa Norte");
      await d.locator("#org-id").fill(identificador);
      const crear = d.getByRole("button", {
        name: "Crear proyecto",
        exact: true,
      });
      if (await crear.isEnabled()) {
        const creado = page.waitForResponse(
          (x) =>
            x.url().endsWith("/organisations") &&
            x.request().method() === "POST"
        );
        await crear.click();
        const x = await creado;
        if (x.status() < 300) {
          expect((await x.json()).organisation.id).not.toBe(identificador);
        } else {
          expect(x.status()).toBe(estado);
          await expect(d).toBeVisible();
        }
      } else {
        await expect(crear).toBeDisabled();
      }
      await marcarYCapturar(
        info,
        page,
        "La pantalla tampoco deja crearlo",
        d.locator("#org-id"),
        d.getByText(/identificador reservado|Ya existe una organización/)
      );
    });
  }

  test("CP-19.3 Solo el superadministrador gestiona proyectos", async ({
    page,
    proyecto,
  }, info) => {
    const r = await pedir("POST", "/organisations", {
      token: proyecto.token,
      cuerpo: { id: unico("otro"), name: "Otro" },
    });
    expect(r.status).toBe(403);
    await entrar(page, proyecto.admin, "/assessments/organisations");
    await expect(page.getByText(/[Ss]olo un superadministrador/)).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "La pantalla de proyectos avisa que no tiene permiso",
      page.getByText(/[Ss]olo un superadministrador/)
    );
    await ficha(info, page, "El servidor responde 403", {
      llamadas: [
        llamada(
          "Un administrador de proyecto intenta crear otro proyecto",
          "POST /organisations",
          r
        ),
      ],
    });
  });
});

test.describe("HU-20 Crear usuarios y asignarles un rol", () => {
  test("CP-20.1 Crear un usuario con rol", async ({
    page,
    browser,
    proyecto,
  }, info) => {
    const nueva = {
      email: `${unico("nueva")}@e2e.local`,
      clave: unico("Clave"),
    };
    await entrar(page, proyecto.admin, "/assessments/users");
    await page.getByRole("button", { name: "Nuevo usuario" }).click();
    const d = page.getByRole("dialog");
    await campo(d, "Correo").fill(nueva.email);
    await campo(d, "Nombre").fill("Persona Nueva");
    await campo(d, "Contraseña inicial").fill(nueva.clave);
    await d.getByText("Evaluador", { exact: true }).click();
    await marcarYCapturar(info, page, "1. Datos de la persona nueva");
    await d.getByRole("button", { name: "Crear usuario" }).click();
    await expect(d).toBeHidden();
    const fila = page.getByRole("row").filter({ hasText: nueva.email });
    await expect(fila).toContainText("Evaluador");
    await marcarYCapturar(
      info,
      page,
      "2. Aparece en el listado con el rol evaluador",
      fila
    );

    const contexto = await browser.newContext({
      baseURL: new URL(page.url()).origin,
    });
    const suya = await contexto.newPage();
    await entrar(suya, nueva);
    await expect(
      suya.getByRole("heading", { name: "Organizaciones", exact: true })
    ).toBeVisible();
    await marcarYCapturar(
      info,
      suya,
      "3. La persona nueva inicia sesión en el proyecto",
      usuarioVisible(suya)
    );
  });

  test("CP-20.2.1 Un correo que ya existe se rechaza con 409", async ({
    page,
    proyecto,
    evaluador,
  }, info) => {
    await entrar(page, proyecto.admin, "/assessments/users");
    await page.getByRole("button", { name: "Nuevo usuario" }).click();
    const d = page.getByRole("dialog");
    await campo(d, "Correo").fill(evaluador.email);
    await campo(d, "Nombre").fill("Repetida");
    await campo(d, "Contraseña inicial").fill("clave-larga-1");
    await d.getByText("Evaluador", { exact: true }).click();
    const creado = page.waitForResponse(
      (r) => r.url().endsWith("/users") && r.request().method() === "POST"
    );
    await d.getByRole("button", { name: "Crear usuario" }).click();
    const rechazo = await creado;
    expect(rechazo.status()).toBe(409);
    const respuesta = await delNavegador(
      "El administrador crea un usuario con un correo repetido",
      rechazo
    );
    await expect(
      page.getByText("Operación fallida").or(page.getByText("Error")).first()
    ).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "La pantalla avisa y no crea el usuario",
      page.getByText("Ese correo ya pertenece a esta organización").first()
    );
    await ficha(info, page, "El servidor responde 409", {
      llamadas: [respuesta],
    });
  });

  test("CP-20.2.2 Una contraseña de menos de 8 caracteres se rechaza", async ({
    page,
    proyecto,
  }, info) => {
    const email = `${unico("corta")}@e2e.local`;
    await entrar(page, proyecto.admin, "/assessments/users");
    await page.getByRole("button", { name: "Nuevo usuario" }).click();
    const d = page.getByRole("dialog");
    await campo(d, "Correo").fill(email);
    await campo(d, "Nombre").fill("Clave Corta");
    await campo(d, "Contraseña inicial").fill("1234567");
    await d.getByRole("button", { name: "Crear usuario" }).click();
    await expect(
      d.getByText("La contraseña debe tener al menos 8 caracteres.")
    ).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "La pantalla pide al menos 8 caracteres",
      d.getByText("La contraseña debe tener al menos 8 caracteres.")
    );
    const r = await proyecto.pedir("POST", "/users", {
      email,
      name: "Clave Corta",
      password: "1234567",
      roleCode: "assessment_evaluator",
    });
    expect(r.status).toBe(400);
    await ficha(info, page, "El servidor responde 400", {
      llamadas: [
        llamada(
          "Se envía una contraseña de 7 caracteres directo al servidor",
          "POST /users",
          r
        ),
      ],
    });
  });

  test("CP-20.3 El evaluador no gestiona usuarios", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const r = await proyecto.pedir(
      "POST",
      "/users",
      {
        email: `${unico("x")}@e2e.local`,
        name: "X",
        password: "clave-larga-1",
      },
      tokenEvaluador
    );
    expect(r.status).toBe(403);
    await entrar(page, evaluador, "/assessments/users");
    await expect(page.getByText(/Solo un administrador/)).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "La pantalla de usuarios avisa que no tiene permiso",
      page.getByText(/Solo un administrador/)
    );
    await ficha(info, page, "El servidor responde 403", {
      llamadas: [
        llamada("El evaluador intenta crear un usuario", "POST /users", r),
      ],
    });
  });
});

test.describe("HU-21 Desactivar usuarios del proyecto", () => {
  test("CP-21.1 Un usuario desactivado ya no puede trabajar", async ({
    page,
    browser,
    proyecto,
    evaluador,
  }, info) => {
    const contexto = await browser.newContext({
      baseURL: "http://localhost:5273",
    });
    const suya = await contexto.newPage();
    await entrar(suya, evaluador);
    const token = await obtenerToken(evaluador.email, evaluador.clave);
    const listar = () =>
      proyecto.pedir("GET", "/assessments/profiles", undefined, token);
    const antes = await listar();
    expect(antes.status).toBe(200);
    await marcarYCapturar(
      info,
      suya,
      "1. La persona tiene su sesión abierta",
      usuarioVisible(suya)
    );
    await entrar(page, proyecto.admin, "/assessments/users");
    const fila = page.getByRole("row").filter({ hasText: evaluador.email });
    page.on("dialog", (d) => void d.accept());
    await fila.getByTitle("Desactivar").click();
    await expect(fila).toContainText("Inactivo");
    const r = await listar();
    expect(r.status).toBe(401);
    await ficha(
      info,
      page,
      "Su token deja de servir en la siguiente petición",
      {
        llamadas: [
          llamada("Antes de desactivarla", "GET /assessments/profiles", {
            status: antes.status,
            body: undefined,
          }),
          llamada(
            "Después de desactivarla, con el mismo token",
            "GET /assessments/profiles",
            r
          ),
        ],
      }
    );
    await page.reload();
    await expect(fila).toContainText("Inactivo");
    await marcarYCapturar(
      info,
      page,
      "2. El administrador la deja inactiva",
      fila
    );
    await suya.reload();
    await expect(suya).toHaveURL(/\/login/);
    await marcarYCapturar(info, suya, "3. Su sesión queda cerrada");
  });

  test("CP-21.2 El administrador no puede desactivarse a sí mismo", async ({
    page,
    proyecto,
  }, info) => {
    const usuarios = await proyecto.pedir("GET", "/users");
    const propia = usuarios.body.find(
      (u: { email: string }) => u.email === proyecto.admin.email
    );
    const desactivar = await proyecto.pedir("PATCH", `/users/${propia.id}`, {
      isActive: false,
    });
    const quitar = await proyecto.pedir("DELETE", `/users/${propia.id}`);
    expect([desactivar.status, quitar.status]).toEqual([409, 409]);
    await entrar(page, proyecto.admin, "/assessments/users");
    const fila = page
      .getByRole("row")
      .filter({ hasText: proyecto.admin.email });
    await expect(fila).toContainText("tú");
    await expect(fila.getByTitle("Desactivar")).toHaveCount(0);
    await marcarYCapturar(
      info,
      page,
      "Su propia fila no tiene botones para desactivar ni quitar",
      fila
    );
    await ficha(info, page, "El servidor responde 409 a las dos cosas", {
      llamadas: [
        llamada(
          "El administrador intenta desactivarse",
          "PATCH /users/(su cuenta)",
          desactivar,
          { isActive: false }
        ),
        llamada(
          "El administrador intenta quitarse",
          "DELETE /users/(su cuenta)",
          quitar
        ),
      ],
    });
  });
});

test("CP-41.2 Solo miembros del proyecto entran a la sala", async ({
  page,
  proyecto,
  tokenSuperadmin,
}, info) => {
  const ajeno = await Proyecto.crear(tokenSuperadmin, "ajeno");
  const perfil = await proyecto.crearPerfil();
  const ev = await proyecto.crearEvaluacion("organizational", perfil.id);
  const conectar = (token?: string) =>
    new Promise<string>((listo) => {
      const s = io("http://localhost:3200/assessments", {
        transports: ["websocket"],
        reconnection: false,
        auth: token ? { token } : {},
      });
      const fin = (texto: string) => {
        listo(texto);
        s.close();
      };
      s.on("connect", () =>
        s.emit("join", { org: proyecto.id, evaluationId: ev.id })
      );
      s.on("disconnect", () => fin("desconectada"));
      s.on("error", (e: { message: string }) => fin(e.message));
      setTimeout(() => fin("aceptada"), 4000);
    });
  const intentos = [
    ["Sin token", undefined, "desconectada"],
    ["Con un token falso", "token-falso", "desconectada"],
    [
      "Persona de otro proyecto",
      ajeno.token,
      "Not a member of this organisation",
    ],
    ["Miembro del proyecto", proyecto.token, "aceptada"],
  ] as const;
  const filas: string[][] = [];
  for (const [quien, token, esperado] of intentos) {
    const obtenido = await conectar(token);
    expect(obtenido).toBe(esperado);
    filas.push([quien, obtenido]);
  }
  await ficha(info, page, "Quién puede entrar a la sala de la evaluación", {
    columnas: ["Quién se conecta", "Respuesta del servidor"],
    filas,
  });
  await entrar(page, ajeno.admin, `/assessments/organizational/${ev.id}`);
  await expect(page.getByText("Evaluation not found").first()).toBeVisible();
  await marcarYCapturar(
    info,
    page,
    "Quien es de otro proyecto tampoco puede abrir la evaluación",
    page.getByText("Evaluation not found")
  );
});

test.describe("HU-16 Iniciar sesión con Google (Google simulado)", () => {
  let emitir: ReturnType<typeof emisorDeGoogle>;
  test.beforeAll(() => {
    emitir = emisorDeGoogle();
  });

  const entrarConGoogle = async (page: Page, credencial: string) => {
    await page.exposeFunction("credencialDeGoogle", () => credencial);
    await page.goto("/login");
    const respuesta = page.waitForResponse((r) =>
      r.url().endsWith("/auth/google")
    );
    await page.getByRole("button", { name: "Google (simulado)" }).click();
    return respuesta;
  };

  test("CP-16.1 Entra una cuenta que ya existe y queda vinculada a Google", async ({
    page,
    evaluador,
  }, info) => {
    const sub = unico("google");
    const r = await entrarConGoogle(
      page,
      emitir({ sub, email: evaluador.email })
    );
    expect(r.status()).toBe(200);
    expect((await r.json()).user.email).toBe(evaluador.email);
    await expect(page).toHaveURL(/\/assessments/);
    await expect(page.getByTitle("Salir")).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "Entra con Google y se ve su usuario",
      usuarioVisible(page)
    );
    const despues = await pedir("POST", "/auth/google", {
      cuerpo: {
        idToken: emitir({ sub, email: `${unico("otro")}@ejemplo.com` }),
      },
    });
    await adjuntar(info, "segundo ingreso reconocido por su cuenta de Google", {
      estado: despues.status,
      usuario: despues.body.user,
    });
    expect(despues.status).toBe(200);
    expect(despues.body.user.id).toBe(evaluador.id);
    await ficha(info, page, "La cuenta queda vinculada a Google", {
      llamadas: [
        llamada(
          "Vuelve a entrar con la misma cuenta de Google, que ahora tiene otro correo",
          "POST /auth/google",
          despues
        ),
      ],
      nota: `El servidor la reconoce por su identificador de Google: devuelve la misma persona, ${evaluador.email}. Google está simulado.`,
    });
  });

  test("CP-16.2 No entran cuentas que nadie creó", async ({ page }, info) => {
    const r = await entrarConGoogle(
      page,
      emitir({ sub: unico("google"), email: `${unico("nadie")}@ejemplo.com` })
    );
    expect(r.status()).toBe(401);
    const respuesta = await delNavegador(
      "Entra con Google un correo que nadie registró",
      r
    );
    await expect(
      page.getByText("Pide a un administrador que la cree")
    ).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "Se le pide solicitar la cuenta a un administrador",
      page.getByText("Pide a un administrador que la cree")
    );
    await ficha(info, page, "El servidor responde 401", {
      llamadas: [respuesta],
    });
    await expect(page).toHaveURL(/\/login/);
  });

  test("CP-16.2 (token ajeno) Un token para otra aplicación o alterado se rechaza con 401", async ({
    page,
    evaluador,
  }, info) => {
    const bueno = { sub: unico("google"), email: evaluador.email };
    const ajeno = await entrarConGoogle(
      page,
      emitir({ ...bueno, aud: "otra-aplicacion" })
    );
    const alterado = await pedir("POST", "/auth/google", {
      cuerpo: { idToken: `${emitir(bueno).slice(0, -8)}AAAAAAAA` },
    });
    await adjuntar(info, "estados", {
      otraAplicacion: ajeno.status(),
      alterado: alterado.status,
    });
    expect(ajeno.status()).toBe(401);
    expect(alterado.status).toBe(401);
    await expect(page.getByText("Token de Google inválido")).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "Mensaje «Token de Google inválido»",
      page.getByText("Token de Google inválido")
    );
    await ficha(info, page, "El servidor responde 401 a los dos tokens", {
      columnas: ["Token de Google", "Respuesta"],
      filas: [
        ["Emitido para otra aplicación", ajeno.status()],
        ["Con la firma alterada", alterado.status],
      ],
    });
  });
});
