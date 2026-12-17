import { Proyecto } from "../apoyo/api";
import { filasDeHoja } from "../apoyo/archivos";
import {
  entrar,
  expect,
  ficha,
  llamada,
  marcarYCapturar,
  test,
} from "../apoyo/base";
import { abrirSeccion, editarPrimerKpi } from "../apoyo/plantillas";

const plantillas = async (p: Proyecto) =>
  (await p.pedir("GET", "/assessments/capacity/templates")).body as {
    id: string;
    version: number;
  }[];

test.describe("HU-43 Versionar las plantillas al editar la estructura", () => {
  test("CP-43.1 Una plantilla sin evaluaciones se edita directamente", async ({
    page,
    tokenSuperadmin,
  }, info) => {
    const p = await Proyecto.crear(tokenSuperadmin, "plantilla");
    const antes = await plantillas(p);
    await entrar(page, p.admin, "/assessments/capacity/admin");
    const d = await editarPrimerKpi(page, "3", (ventana) =>
      marcarYCapturar(info, page, "Se cambia el peso del KPI a 3", ventana)
    );
    await expect(d).toBeHidden();
    const peso = page.getByText("Peso: 3").first();
    await expect(peso).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "El KPI queda con peso 3 en la misma plantilla",
      peso
    );
    const despues = await plantillas(p);
    expect(despues.map((t) => [t.id, t.version])).toEqual(
      antes.map((t) => [t.id, t.version])
    );
    await ficha(info, page, "La plantilla es la misma antes y después", {
      columnas: ["Momento", "Identificador de la plantilla", "Versión"],
      filas: [
        ...antes.map((t) => ["Antes de editar", t.id, t.version]),
        ...despues.map((t) => ["Después de editar", t.id, t.version]),
      ],
    });
  });

  test("CP-43.2 · CP-43.3 Una plantilla usada exige confirmación y genera una versión nueva", async ({
    page,
    tokenSuperadmin,
  }, info) => {
    const p = await Proyecto.crear(tokenSuperadmin, "version");
    const perfil = await p.crearPerfil();
    const ev = await p.crearEvaluacion("capacity", perfil.id);
    const kpi = ev.template.sections[0].indicators[0];
    await p.calificar("capacity", ev.id, [{ indicador: kpi, nota: 7 }]);
    const sinConfirmar = await p.pedir(
      "PATCH",
      `/assessments/capacity/indicators/${kpi.id}`,
      { weight: 4 }
    );
    expect(sinConfirmar.status).toBe(409);
    await entrar(page, p.admin, "/assessments/capacity/admin");
    const avisos: string[] = [];
    page.on("dialog", (d) => {
      avisos.push(d.message());
      void d.accept();
    });
    const d = await editarPrimerKpi(page, "4");
    await expect(d).toBeHidden();
    await abrirSeccion(page, "Área 1:");
    const peso = page.getByText("Peso: 4").first();
    await expect(peso).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "Después de confirmar, el KPI queda con peso 4",
      peso
    );
    expect(avisos.join(" ")).toContain("evaluación activa");
    await ficha(info, page, "Sin confirmar, el servidor responde 409", {
      llamadas: [
        llamada(
          "El administrador cambia el peso sin confirmar",
          `PATCH /assessments/capacity/indicators/${kpi.code}`,
          sinConfirmar,
          { weight: 4 }
        ),
      ],
      nota: `La plataforma pide confirmar con este aviso del navegador: «${avisos[0]}»`,
    });
    const versiones = (await plantillas(p)).map((t) => t.version);
    expect(Math.max(...versiones)).toBe(2);
    const abierta = await p.leerEvaluacion("capacity", ev.id);
    expect(abierta.template.version).toBe(1);
    expect(Number(abierta.template.sections[0].indicators[0].weight)).toBe(
      Number(kpi.weight)
    );
    const nueva = await p.crearEvaluacion(
      "capacity",
      (await p.crearPerfil()).id
    );
    expect(nueva.template.version).toBe(2);
    await ficha(
      info,
      page,
      "La evaluación existente sigue en la versión 1 y la nueva usa la 2",
      {
        columnas: [
          "Evaluación",
          "Versión de la plantilla",
          `Peso de ${kpi.code}`,
        ],
        filas: [
          ["Creada antes del cambio", abierta],
          ["Creada después del cambio", nueva],
        ].map(([nombre, e]) => {
          const { template } = e as typeof nueva;
          return [
            nombre as string,
            template.version,
            Number(
              template.sections[0].indicators.find((i) => i.code === kpi.code)!
                .weight
            ),
          ];
        }),
      }
    );
  });
});

test.describe("HU-44 Desactivar indicadores sin borrarlos", () => {
  test("CP-44.1 Un indicador nunca se borra", async ({
    page,
    tokenSuperadmin,
  }, info) => {
    const p = await Proyecto.crear(tokenSuperadmin, "inactivo");
    const perfil = await p.crearPerfil();
    await entrar(page, p.admin, "/assessments/capacity/admin");
    page.on("dialog", (d) => void d.accept());
    await abrirSeccion(page, "Área 1:");
    await page.getByTitle("Desactivar KPI").first().click();
    const inactivo = page.getByText("Inactivo", { exact: true }).first();
    await expect(inactivo).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "1. El KPI queda inactivo en la estructura",
      inactivo
    );
    const ev = await p.crearEvaluacion("capacity", perfil.id);
    await page.goto(`/assessments/capacity/${ev.id}`);
    await expect(page.getByText("0 / 29")).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "2. Ya no aparece en una evaluación nueva (29 en vez de 30)",
      page.getByText("0 / 29")
    );
    await page.goto("/assessments");
    await page.getByRole("button", { name: "KPI aplicables" }).click();
    const d = page.getByRole("dialog");
    await d.getByRole("button", { name: /Capacidades/ }).click();
    const seccion = d.locator("div.rounded-2xl").filter({ hasText: "Área 1:" });
    await seccion.getByRole("button").last().click();
    await expect(seccion.getByText("Inactivo")).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "3. Sigue en la selección de KPI aplicables como inactivo",
      seccion.getByText("Inactivo")
    );
  });
});

test.describe("HU-51 Corregir los defectos pendientes de la demo", () => {
  test("CP-51.1 El botón de exportar del listado funciona", async ({
    page,
    proyecto,
  }, info) => {
    const perfil = await proyecto.crearPerfil();
    await proyecto.crearEvaluacion("organizational", perfil.id);
    await entrar(page, proyecto.admin, "/assessments/organizational");
    const boton = page.getByRole("button", { name: "Exportar reporte" });
    await marcarYCapturar(info, page, "Botón Exportar reporte", boton);
    const descarga = page.waitForEvent("download");
    await boton.click();
    const archivo = await descarga;
    expect(archivo.suggestedFilename()).toMatch(/\.xlsx$/);
    const ruta = (await archivo.path())!;
    await info.attach(archivo.suggestedFilename(), { path: ruta });
    const filas = filasDeHoja(ruta, 1);
    expect(JSON.stringify(filas)).toContain(perfil.name);
    const cabecera = filas.findIndex((f) => f.filter(Boolean).length > 2);
    await ficha(
      info,
      page,
      `Contenido del archivo descargado: ${archivo.suggestedFilename()}`,
      {
        columnas: ["Columna del archivo", "Primera fila"],
        filas: filas[cabecera].map((c, i) => [
          c,
          filas[cabecera + 1][i] || "—",
        ]),
      }
    );
  });

  test("CP-51.2 Eliminar una sección la desactiva", async ({
    page,
    tokenSuperadmin,
  }, info) => {
    const p = await Proyecto.crear(tokenSuperadmin, "seccion");
    const perfil = await p.crearPerfil();
    const previa = await p.evaluacionCompletada("capacity", perfil.id);
    await entrar(page, p.admin, "/assessments/capacity/admin");
    page.on("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Eliminar" }).last().click();
    await expect(page.getByText("Área 4:")).toHaveCount(0);
    await marcarYCapturar(
      info,
      page,
      "La estructura ya solo tiene las áreas 1, 2 y 3"
    );
    const vieja = await p.leerEvaluacion("capacity", previa.id);
    expect(vieja.template.sections).toHaveLength(4);
    await page.goto(`/assessments/capacity/${previa.id}/summary`);
    await expect(page.getByText("30 / 30")).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "La evaluación anterior conserva el área 4 y sus 30 KPI",
      page
        .getByRole("row")
        .filter({ hasText: previa.template.sections[3].name }),
      page.getByText("30 / 30")
    );
  });
});
