import { Proyecto, unico } from "../apoyo/api";
import {
  campo,
  delNavegador,
  elegirPais,
  entrar,
  expect,
  ficha,
  filaKpi,
  llamada,
  marcarYCapturar,
  registrarOrganizacion,
  test,
} from "../apoyo/base";

const guardarPerfil = (page: import("@playwright/test").Page) => {
  const r = page.waitForResponse(
    (x) => x.url().endsWith("/profiles") && x.request().method() === "POST"
  );
  return page
    .getByRole("button", { name: "Guardar", exact: true })
    .click()
    .then(() => r);
};

test.describe("HU-24 Registrar las organizaciones evaluadas", () => {
  test("CP-24.1 Registro correcto", async ({ page, evaluador }, info) => {
    const nombre = unico("Cooperativa Alfa");
    await entrar(page, evaluador);
    await registrarOrganizacion(page, {
      nombre,
      alLlenar: () =>
        marcarYCapturar(info, page, "1. Datos de la organización"),
    });
    const r = await guardarPerfil(page);
    expect(r.status(), await r.text()).toBe(201);
    await page.goto("/assessments");
    const fila = page.getByRole("row").filter({ hasText: nombre });
    await expect(fila).toContainText("cacao");
    await marcarYCapturar(info, page, "2. Queda en su listado", fila);
  });

  test("CP-24.1 (con teléfono) Se registra con teléfono y después se puede quitar", async ({
    page,
    evaluador,
  }, info) => {
    const nombre = unico("Cooperativa Beta");
    await entrar(page, evaluador);
    await registrarOrganizacion(page, {
      nombre,
      telefono: "987654321",
      alLlenar: () =>
        marcarYCapturar(
          info,
          page,
          "1. Se registra con teléfono",
          campo(page, "Teléfono")
        ),
    });
    const creada = await guardarPerfil(page);
    expect(creada.status()).toBe(201);
    const { id, contactPhone } = await creada.json();
    expect(contactPhone).toBe("+593 987654321");

    await page.goto(`/assessments/${id}/edit`);
    await page.getByRole("button", { name: "Siguiente" }).click();
    await expect(campo(page, "Teléfono")).toHaveValue("+593 987654321");
    await campo(page, "Teléfono").fill("");
    await marcarYCapturar(
      info,
      page,
      "2. Al editarla se borra el teléfono",
      campo(page, "Teléfono")
    );
    await page.getByRole("button", { name: "Siguiente" }).click();
    await page.getByRole("button", { name: "Siguiente" }).click();
    const cambio = page.waitForResponse(
      (r) => r.request().method() === "PATCH" && r.url().includes(id)
    );
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    const editada = await cambio;
    expect(editada.status(), await editada.text()).toBe(200);
    expect((await editada.json()).contactPhone).toBeNull();

    await page.goto(`/assessments/${id}/edit`);
    await page.getByRole("button", { name: "Siguiente" }).click();
    await expect(campo(page, "Nombre de la organización")).toHaveValue(nombre);
    await expect(campo(page, "Teléfono")).not.toHaveValue(/987654321/);
    await marcarYCapturar(
      info,
      page,
      "3. Al volver a abrirla sigue registrada y sin teléfono",
      campo(page, "Teléfono")
    );
  });

  test("CP-24.2.1 Un nombre repetido se rechaza con 409", async ({
    page,
    proyecto,
    evaluador,
  }, info) => {
    const { name } = await proyecto.crearPerfil();
    await entrar(page, evaluador);
    await registrarOrganizacion(page, {
      nombre: name,
      telefono: "987654321",
    });
    const rechazo = await guardarPerfil(page);
    expect(rechazo.status()).toBe(409);
    const respuesta = await delNavegador(
      "Se registra una organización con un nombre que ya existe",
      rechazo
    );
    await expect(page.getByText("Error").first()).toBeVisible();
    await marcarYCapturar(info, page, "La pantalla avisa y no la registra");
    await ficha(info, page, "El servidor responde 409", {
      llamadas: [respuesta],
    });
  });

  test("CP-24.2.2 El número de socios 0 se rechaza", async ({
    page,
    proyecto,
    evaluador,
  }, info) => {
    const datos = {
      name: unico("Cero"),
      type: "COMPANY",
      country: "EC",
      mainProduct: "cacao",
      memberCount: 0,
    };
    const r = await proyecto.pedir("POST", "/assessments/profiles", datos);
    expect(r.status).toBe(400);
    await ficha(info, page, "El servidor responde 400", {
      llamadas: [
        llamada(
          "Se registra una organización con 0 socios",
          "POST /assessments/profiles",
          r,
          datos
        ),
      ],
    });
    await entrar(page, evaluador, "/assessments/new");
    await page.getByRole("button", { name: "Siguiente" }).click();
    await campo(page, "Nombre de la organización").fill("Cero socios");
    await elegirPais(page, "Ecuador");
    await campo(page, "N° Socios").fill("0");
    await expect(
      page.getByText("Debe ser un número igual o mayor a 1")
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Siguiente" })
    ).toBeDisabled();
    await marcarYCapturar(
      info,
      page,
      "El formulario exige 1 socio o más y no deja seguir",
      campo(page, "N° Socios"),
      page.getByText("Debe ser un número igual o mayor a 1")
    );
  });

  test("CP-24.2.3 El teléfono «+593 999999999» se registra", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const nombre = unico("Con teléfono");
    await entrar(page, evaluador, "/assessments/new");
    await page.getByRole("button", { name: "Siguiente" }).click();
    await campo(page, "Nombre de la organización").fill(nombre);
    await elegirPais(page, "Ecuador");
    await campo(page, "N° Socios").fill("12");
    await campo(page, "Teléfono").fill("999999999");
    await expect(campo(page, "Teléfono")).toHaveValue("+593 999999999");
    await marcarYCapturar(
      info,
      page,
      "1. Se escribe el teléfono +593 999999999",
      campo(page, "Teléfono")
    );
    await page.getByRole("button", { name: "Siguiente" }).click();
    await campo(page, "Producto Principal").fill("café");
    await page.getByRole("button", { name: "Siguiente" }).click();
    expect((await guardarPerfil(page)).status()).toBe(201);
    const lista = await proyecto.pedir(
      "GET",
      "/assessments/profiles",
      undefined,
      tokenEvaluador
    );
    const guardada = lista.body.find(
      (p: { name: string }) => p.name === nombre
    );
    expect(guardada.contactPhone).toBe("+593 999999999");
    await page.goto(`/assessments/${guardada.id}/edit`);
    await page.getByRole("button", { name: "Siguiente" }).click();
    await expect(campo(page, "Teléfono")).toHaveValue("+593 999999999");
    await marcarYCapturar(
      info,
      page,
      "2. La organización queda registrada con ese teléfono",
      campo(page, "Teléfono")
    );
  });

  test("CP-24.2.4 El teléfono «+593999999999» se rechaza con 400", async ({
    page,
    proyecto,
    evaluador,
  }, info) => {
    const datos = {
      name: unico("Mal teléfono"),
      type: "COMPANY",
      country: "EC",
      mainProduct: "cacao",
      memberCount: 5,
      contactPhone: "+593999999999",
    };
    const r = await proyecto.pedir("POST", "/assessments/profiles", datos);
    expect(r.status).toBe(400);
    await ficha(info, page, "El servidor responde 400", {
      llamadas: [
        llamada(
          "Se registra con el teléfono pegado, sin espacio tras el código del país",
          "POST /assessments/profiles",
          r,
          datos
        ),
      ],
    });
    await entrar(page, evaluador, "/assessments/new");
    await page.getByRole("button", { name: "Siguiente" }).click();
    await elegirPais(page, "Ecuador");
    await campo(page, "Teléfono").fill("99999");
    await expect(
      page.getByText("Se deben ingresar exactamente 9 dígitos")
    ).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "El formulario pone el espacio y exige 9 dígitos",
      campo(page, "Teléfono"),
      page.getByText("Se deben ingresar exactamente 9 dígitos")
    );
  });
});

test.describe("HU-26 Agrupar organizaciones en asociaciones de nivel 2", () => {
  test("CP-26.1 Una asociación de nivel 2 agrupa miembros", async ({
    page,
    evaluador,
  }, info) => {
    const asociacion = unico("Asociación Sur");
    const miembro = unico("Miembro Uno");
    await entrar(page, evaluador, "/assessments/new");
    await page.getByRole("radio", { name: /Nivel 2/ }).click();
    await campo(page, "Número de organizaciones miembro").fill("1");
    await page.getByRole("button", { name: "Siguiente" }).click();
    await campo(page, "Nombre de la organización").fill(asociacion);
    await elegirPais(page, "Ecuador");
    await campo(page, "N° Socios").fill("100");
    await campo(page, "Teléfono").fill("987654321");
    await page.getByRole("button", { name: "Siguiente" }).click();
    await campo(page, "Producto Principal").fill("cacao");
    await page.getByRole("button", { name: "Siguiente" }).click();
    expect((await guardarPerfil(page)).status()).toBe(201);
    await expect(
      page.getByText(`Creando organización 1 de 1`, { exact: false })
    ).toBeVisible();
    await page.getByRole("button", { name: "Siguiente" }).click();
    await campo(page, "Nombre de la organización").fill(miembro);
    await elegirPais(page, "Ecuador");
    await campo(page, "N° Socios").fill("20");
    await campo(page, "Teléfono").fill("987654322");
    await page.getByRole("button", { name: "Siguiente" }).click();
    await campo(page, "Producto Principal").fill("cacao");
    await page.getByRole("button", { name: "Siguiente" }).click();
    expect((await guardarPerfil(page)).status()).toBe(201);
    await page.goto("/assessments");
    const fila = page.getByRole("row").filter({ hasText: asociacion });
    await fila.getByRole("button", { name: /Mostrar organizaciones/ }).click();
    await expect(page.getByText(miembro)).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "1. El miembro aparece debajo de su asociación",
      fila,
      page.getByText(miembro)
    );
    await page.goto("/assessments/organizational");
    await page
      .getByRole("row")
      .filter({ hasText: asociacion })
      .getByTitle("Ver asociación")
      .first()
      .click();
    await expect(page.getByText("Panel de la Asociación")).toBeVisible();
    await expect(page.getByText(miembro).first()).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "2. La ficha de la asociación muestra al miembro",
      page.getByText(miembro).first()
    );
  });

  test("CP-26.2 Una organización no puede ser su propio miembro", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil(
      { associationLevel: "LEVEL_2" },
      tokenEvaluador
    );
    const r = await proyecto.pedir(
      "PATCH",
      `/assessments/profiles/${perfil.id}`,
      { parentProfileId: perfil.id }
    );
    expect(r.status).toBe(400);
    const otra = await proyecto.crearPerfil(
      { associationLevel: "LEVEL_2" },
      tokenEvaluador
    );
    await entrar(page, evaluador, `/assessments/${perfil.id}/edit`);
    await page
      .getByRole("radio", { name: "Organización", exact: true })
      .click();
    await page.getByRole("combobox").last().click();
    await expect(
      page.getByRole("option", { name: "Ninguna", exact: true })
    ).toBeVisible();
    await expect(page.getByRole("option", { name: otra.name })).toBeVisible();
    await expect(page.getByRole("option", { name: perfil.name })).toHaveCount(
      0
    );
    await marcarYCapturar(
      info,
      page,
      `Entre las asociaciones no se ofrece ella misma (${perfil.name})`,
      page.getByRole("listbox")
    );
    await ficha(info, page, "El servidor responde 400", {
      llamadas: [
        llamada(
          "Se intenta registrar la organización como miembro de sí misma",
          "PATCH /assessments/profiles/(la organización)",
          r,
          { parentProfileId: "(la misma organización)" }
        ),
      ],
    });
  });
});

test.describe("HU-27 Conservar el borrador del registro", () => {
  test("CP-27.1 · CP-27.2 El borrador se recupera y se borra al guardar", async ({
    page,
    context,
    evaluador,
  }, info) => {
    const nombre = unico("Borrador");
    await entrar(page, evaluador, "/assessments/new");
    await page
      .getByRole("radio", { name: "Organización", exact: true })
      .click();
    await page.getByRole("button", { name: "Siguiente" }).click();
    await campo(page, "Nombre de la organización").fill(nombre);
    await campo(page, "N° Socios").fill("33");
    await marcarYCapturar(
      info,
      page,
      "1. Formulario a medio llenar, antes de cerrar la pestaña"
    );
    await page.close();

    const otra = await context.newPage();
    await otra.goto("/assessments/new");
    await expect(otra.getByText("Borrador recuperado").first()).toBeVisible();
    await expect(campo(otra, "Nombre de la organización")).toHaveValue(nombre);
    await expect(campo(otra, "N° Socios")).toHaveValue("33");
    await marcarYCapturar(
      info,
      otra,
      "2. En una pestaña nueva se recupera lo escrito",
      campo(otra, "Nombre de la organización"),
      campo(otra, "N° Socios"),
      otra.getByText("Borrador recuperado").first()
    );
    await elegirPais(otra, "Ecuador");
    await campo(otra, "Teléfono").fill("987654321");
    await otra.getByRole("button", { name: "Siguiente" }).click();
    await campo(otra, "Producto Principal").fill("cacao");
    await otra.getByRole("button", { name: "Siguiente" }).click();
    expect((await guardarPerfil(otra)).status()).toBe(201);
    await expect(otra).toHaveURL(/\/assessments(\/organizational)?\/?$/);
    const quedan = await otra.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.includes("new-profile"))
    );
    expect(quedan).toEqual([]);
    await otra.goto("/assessments/new");
    await otra.getByRole("button", { name: "Siguiente" }).click();
    await expect(campo(otra, "Nombre de la organización")).toHaveValue("");
    await marcarYCapturar(
      info,
      otra,
      "3. Después de registrarla el formulario empieza vacío",
      campo(otra, "Nombre de la organización")
    );
  });
});

test.describe("HU-28 Seleccionar los indicadores que aplican a cada organización", () => {
  test("CP-28.1 Un indicador excluido no se evalúa", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    await entrar(page, evaluador);
    await page
      .getByRole("row")
      .filter({ hasText: perfil.name })
      .getByRole("button", { name: "KPI aplicables" })
      .click();
    const d = page.getByRole("dialog");
    const seccion = d
      .locator("div.rounded-2xl")
      .filter({ hasText: "Dimensión 3:" });
    await seccion.getByRole("button").last().click();
    await seccion
      .locator("label")
      .filter({ hasText: "KPI 3.5" })
      .getByRole("checkbox")
      .uncheck();
    await expect(d.getByText("10/11 aplican")).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "1. Se desmarca el KPI 3.5",
      seccion.locator("label").filter({ hasText: "KPI 3.5" }),
      d.getByText("10/11 aplican")
    );
    await d.getByRole("button", { name: "Guardar" }).click();
    await expect(d).toBeHidden();
    const ev = await proyecto.crearEvaluacion("organizational", perfil.id);
    const excluido = ev.template.sections
      .flatMap((s) => s.indicators)
      .find((i) => i.code === "KPI 3.5")!;
    await page.goto(`/assessments/organizational/${ev.id}`);
    await expect(page.getByText("0 / 72")).toBeVisible();
    for (const s of ev.template.sections.slice(0, 2)) {
      await proyecto.calificar(
        "organizational",
        ev.id,
        s.indicators.map((indicador) => ({ indicador, nota: 8 }))
      );
    }
    await page.reload();
    await page.getByRole("button", { name: "Siguiente Dimensión" }).click();
    await expect(page.getByRole("heading", { level: 2 })).toContainText(
      "Dimensión 2"
    );
    await page.getByRole("button", { name: "Siguiente Dimensión" }).click();
    await expect(page.getByText("0 / 10")).toBeVisible();
    await expect(page.getByText(excluido.name, { exact: true })).toHaveCount(0);
    const vecinos = ev.template.sections[2].indicators.filter((i) =>
      ["KPI 3.4", "KPI 3.6"].includes(i.code)
    );
    await marcarYCapturar(
      info,
      page,
      "2. En la dimensión 3 se pasa del KPI 3.4 al 3.6",
      ...vecinos.map((i) => filaKpi(page, i.name))
    );
    await proyecto.calificarTodo("organizational", ev, (i) =>
      i.code === "KPI 3.5" ? 1 : 8
    );
    await proyecto.completar("organizational", ev.id);
    await page.goto(`/assessments/organizational/${ev.id}/summary`);
    await expect(page.getByText("72 / 72")).toBeVisible();
    await expect(page.getByText("8.0").first()).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "3. Se completa con 72 de 72 y el puntaje no baja de 8.0",
      page.getByText("72 / 72"),
      page.getByText("8.0").first()
    );
  });

  test("CP-28.2 Excluir una sección excluye sus indicadores", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    await entrar(page, evaluador);
    await page
      .getByRole("row")
      .filter({ hasText: perfil.name })
      .getByRole("button", { name: "KPI aplicables" })
      .click();
    const d = page.getByRole("dialog");
    await d.getByRole("checkbox", { name: /Dimensión 2:/ }).uncheck();
    await marcarYCapturar(
      info,
      page,
      "1. Se desmarca la dimensión 2",
      d.locator("div.rounded-2xl").filter({ hasText: "Dimensión 2:" })
    );
    await d.getByRole("button", { name: "Guardar" }).click();
    await expect(d).toBeHidden();
    const ev = await proyecto.crearEvaluacion("organizational", perfil.id);
    await page.goto(`/assessments/organizational/${ev.id}`);
    await expect(page.getByText("0 / 58")).toBeVisible();
    await proyecto.calificar(
      "organizational",
      ev.id,
      ev.template.sections[0].indicators.map((indicador) => ({
        indicador,
        nota: 8,
      }))
    );
    await page.reload();
    await page.getByRole("button", { name: "Siguiente Dimensión" }).click();
    const segunda = ev.template.sections.find((s) => s.number === 2)!;
    await expect(page.getByText(/KPI completados/).last()).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "2. La dimensión 2 no muestra ningún KPI"
    );
    for (const i of segunda.indicators) {
      await expect(page.getByText(i.name, { exact: true })).toHaveCount(0);
    }
  });

  test("CP-28.3 La exclusión vale en todas las versiones y solo en esa organización", async ({
    page,
    tokenSuperadmin,
  }, info) => {
    const p = await Proyecto.crear(tokenSuperadmin, "versiones");
    const una = await p.crearPerfil();
    const otra = await p.crearPerfil();
    const v1 = await p.crearEvaluacion("capacity", una.id);
    const v1Otra = await p.crearEvaluacion("capacity", otra.id);
    const kpi = v1.template.sections[0].indicators[0];
    const cambio = await p.pedir(
      "PATCH",
      `/assessments/capacity/indicators/${kpi.id}`,
      { weight: 5 }
    );
    expect(cambio.status).toBe(200);
    await entrar(page, p.admin);
    await page
      .getByRole("row")
      .filter({ hasText: una.name })
      .getByRole("button", { name: "KPI aplicables" })
      .click();
    const d = page.getByRole("dialog");
    await d.getByRole("button", { name: /Capacidades/ }).click();
    const seccion = d.locator("div.rounded-2xl").filter({ hasText: "Área 1:" });
    await seccion.getByRole("button").last().click();
    await seccion
      .locator("label")
      .filter({ hasText: kpi.code })
      .first()
      .getByRole("checkbox")
      .uncheck();
    await marcarYCapturar(
      info,
      page,
      `1. Se excluye ${kpi.code} en la primera organización`,
      seccion.locator("label").filter({ hasText: kpi.code }).first()
    );
    await d.getByRole("button", { name: "Guardar" }).click();
    await expect(d).toBeHidden();
    const abierta = await p.leerEvaluacion("capacity", v1.id);
    expect(abierta.template.version).toBe(1);
    await page.goto(`/assessments/capacity/${v1.id}`);
    await expect(page.getByText("0 / 29")).toBeVisible();
    await expect(page.getByText(kpi.name, { exact: true })).toHaveCount(0);
    await marcarYCapturar(
      info,
      page,
      `2. Su evaluación con la versión 1 ya no incluye ${kpi.code}`,
      page.getByText("0 / 29")
    );
    await page.goto(`/assessments/capacity/${v1Otra.id}`);
    await expect(page.getByText("0 / 30")).toBeVisible();
    await expect(
      page.getByText(kpi.name, { exact: true }).first()
    ).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      `3. La otra organización sigue evaluando ${kpi.code}`,
      filaKpi(page, kpi.name),
      page.getByText("0 / 30")
    );
    const deLaOtra = await p.leerEvaluacion("capacity", v1Otra.id);
    const versiones = await p.pedir("GET", "/assessments/capacity/templates");
    const aplica = (e: typeof abierta) =>
      e.template.sections[0].indicators.find((i) => i.code === kpi.code)!
        .applicable === false
        ? "no aplica"
        : "aplica";
    await ficha(info, page, `Dónde vale la exclusión de ${kpi.code}`, {
      columnas: ["Organización", "Versión de su evaluación", kpi.code],
      filas: [
        [una.name, abierta.template.version, aplica(abierta)],
        [otra.name, deLaOtra.template.version, aplica(deLaOtra)],
      ],
      nota: `La exclusión se guardó cuando la plantilla ya iba por la versión ${Math.max(...versiones.body.map((t: { version: number }) => t.version))}.`,
    });
  });
});
