import {
  expect,
  test as base,
  type Locator,
  type Page,
  type TestInfo,
} from "@playwright/test";
import { obtenerToken, Proyecto, superadmin, type Cuenta } from "./api";
import { capturar } from "./evidencia";
import { simularBotonDeGoogle } from "./google";

export { delNavegador, ficha, llamada, marcarYCapturar } from "./evidencia";

interface DeTest {
  pantallaFinal: void;
  evaluador: Cuenta;
  tokenEvaluador: string;
}

interface DeTrabajador {
  tokenSuperadmin: string;
  proyecto: Proyecto;
}

export const test = base.extend<DeTest, DeTrabajador>({
  context: async ({ context }, usar) => {
    await simularBotonDeGoogle(context);
    await usar(context);
  },
  pantallaFinal: [
    async ({ browser, page }, usar, info) => {
      await usar();
      const conEvidencia = info.attachments.some(
        (a) => a.contentType === "image/png"
      );
      const bien = info.status === info.expectedStatus;
      const abiertas = browser.contexts().flatMap((c) => c.pages());
      for (const abierta of abiertas) {
        if (conEvidencia && bien) continue;
        if (abierta.url() === "about:blank") continue;
        const nombre =
          abierta === page ? "pantalla final" : "pantalla de la otra sesión";
        await info.attach(nombre, {
          body: await capturar(abierta),
          contentType: "image/png",
        });
      }
      for (const contexto of browser.contexts()) {
        if (contexto !== page.context()) await contexto.close();
      }
    },
    { auto: true },
  ],
  tokenSuperadmin: [
    async ({}, usar) => {
      await usar(await obtenerToken(superadmin.email, superadmin.clave));
    },
    { scope: "worker" },
  ],
  proyecto: [
    async ({ tokenSuperadmin }, usar) => {
      await usar(await Proyecto.crear(tokenSuperadmin));
    },
    { scope: "worker" },
  ],
  evaluador: async ({ proyecto }, usar) => {
    await usar(await proyecto.crearUsuario("assessment_evaluator"));
  },
  tokenEvaluador: async ({ evaluador }, usar) => {
    await usar(await obtenerToken(evaluador.email, evaluador.clave));
  },
});

export { expect };

export async function llenarIngreso(page: Page, email: string, clave: string) {
  await page.goto("/login");
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña").fill(clave);
  await page.getByRole("button", { name: "Ingresar" }).click();
}

export async function entrar(
  page: Page,
  cuenta: { email: string; clave: string },
  ruta = "/assessments"
) {
  await llenarIngreso(page, cuenta.email, cuenta.clave);
  await expect(page).toHaveURL(/\/assessments/);
  await expect(page.getByTitle("Salir")).toBeVisible();
  if (ruta !== "/assessments") await page.goto(ruta);
}

export const aviso = (page: Page, texto: string | RegExp) =>
  page.getByText(texto).first();

export function campo(raiz: Page | Locator, etiqueta: string | RegExp) {
  return raiz
    .locator("label")
    .filter({ hasText: etiqueta })
    .first()
    .locator("xpath=following::*[self::input or self::textarea][1]");
}

export function filaKpi(page: Page, nombre: string) {
  return page
    .getByRole("button")
    .filter({ has: page.getByText(nombre, { exact: true }) })
    .first()
    .locator("xpath=..");
}

export async function calificarEnPantalla(
  page: Page,
  nombre: string,
  nota: number,
  observacion?: string,
  riesgo?: string
) {
  const fila = filaKpi(page, nombre);
  const texto = fila.getByPlaceholder("Justifica la calificación");
  if (!(await texto.isVisible())) {
    await fila.getByText(nombre, { exact: true }).click();
  }
  await fila.getByRole("button", { name: String(nota), exact: true }).click();
  if (observacion !== undefined) await texto.fill(observacion);
  if (riesgo !== undefined) {
    await fila.getByPlaceholder("Describe el riesgo identificado").fill(riesgo);
  }
  return fila;
}

export async function guardar(page: Page) {
  const respuesta = page.waitForResponse(
    (r) => r.url().includes("/responses") && r.request().method() === "PUT"
  );
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  return respuesta;
}

export async function elegirPais(page: Page, pais: string) {
  await page.getByRole("combobox").filter({ hasText: "Selecciona" }).click();
  await page.getByRole("option", { name: pais, exact: true }).click();
  await expect(campo(page, "Teléfono")).toHaveValue(/^\+\d+ /);
}

export async function registrarOrganizacion(
  page: Page,
  datos: {
    nombre: string;
    telefono?: string;
    alLlenar?: () => Promise<void>;
  }
) {
  await page.goto("/assessments/new");
  await page.getByRole("radio", { name: "Organización", exact: true }).click();
  await page.getByRole("button", { name: "Siguiente" }).click();
  await campo(page, "Nombre de la organización").fill(datos.nombre);
  await elegirPais(page, "Ecuador");
  await campo(page, "N° Socios").fill("45");
  if (datos.telefono) await campo(page, "Teléfono").fill(datos.telefono);
  await datos.alLlenar?.();
  await page.getByRole("button", { name: "Siguiente" }).click();
  await campo(page, "Producto Principal").fill("cacao");
  await page.getByRole("button", { name: "Siguiente" }).click();
  await expect(page.getByText("Marca las dimensiones")).toBeVisible();
}

export async function completarEnPantalla(page: Page) {
  await page.getByRole("button", { name: "Completar Evaluación" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByText("Revisé las calificaciones y observaciones").click();
  await page.getByRole("button", { name: "Sí, completar evaluación" }).click();
}

export function adjuntar(info: TestInfo, nombre: string, datos: unknown) {
  return info.attach(nombre, {
    body: JSON.stringify(datos, null, 2),
    contentType: "application/json",
  });
}

export async function abrirHerramienta(
  page: Page,
  organizacion: string,
  herramienta: "Organizativa" | "Capacidades" | "Riesgos"
) {
  await page.goto("/assessments");
  await page
    .getByRole("row")
    .filter({ hasText: organizacion })
    .getByRole("button", { name: herramienta, exact: true })
    .click();
  await page
    .getByRole("row")
    .filter({ hasText: organizacion })
    .getByRole("button", { name: "Ver evaluación" })
    .click();
  await page.waitForURL(/\/(organizational|capacity|risk)\/[a-z0-9]+/);
  return page.url().match(/(?:organizational|capacity|risk)\/([^/?]+)/)![1];
}
