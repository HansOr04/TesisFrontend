import { pedir, Proyecto, type Evaluacion } from "../apoyo/api";
import {
  adjuntar,
  calificarEnPantalla,
  campo,
  entrar,
  expect,
  ficha,
  filaKpi,
  guardar,
  llamada,
  marcarYCapturar,
  test,
} from "../apoyo/base";

type Pagina = import("@playwright/test").Page;

const primero = (ev: Evaluacion) => ev.template.sections[0].indicators[0];
const medidas = async (p: Proyecto, h: string, id: string) =>
  (await p.pedir("GET", `/assessments/${h}/evaluations/${id}/measures`)).body;

async function abrirPlanificar(page: Pagina, nombre: string) {
  await page
    .getByRole("button")
    .filter({ hasText: nombre })
    .filter({ hasText: "KPI" })
    .first()
    .click();
  await page.getByRole("button", { name: "Planificar medida" }).first().click();
  return page.getByRole("dialog").last();
}

test.describe("HU-32 Crear medidas de mejora para los indicadores críticos", () => {
  test("CP-32.1 Crear una medida para un indicador crítico", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    const ev = await proyecto.crearEvaluacion("organizational", perfil.id);
    const kpi = primero(ev);
    await proyecto.calificar("organizational", ev.id, [
      { indicador: kpi, nota: 4 },
    ]);
    await entrar(
      page,
      evaluador,
      `/assessments/organizational/${ev.id}/summary`
    );
    const d = await abrirPlanificar(page, kpi.name);
    await d.getByPlaceholder("Nombre corto de la medida").fill("Capacitar");
    await d
      .getByPlaceholder("¿Qué se va a hacer")
      .fill("Plan anual de capacitación del personal");
    await d.getByPlaceholder("Cargo o persona responsable").fill("Gerencia");
    await d.locator('input[type="date"]').nth(0).fill("2027-01-11");
    await d.locator('input[type="date"]').nth(1).fill("2027-03-11");
    await marcarYCapturar(
      info,
      page,
      "1. Medida con responsable, inicio y fin"
    );
    await d.getByRole("button", { name: "Crear medida" }).click();
    await expect(page.getByText("Medida creada").first()).toBeVisible();
    await page.goto(`/assessments/organizational/${ev.id}/action-plan`);
    await expect(page.getByText("Capacitar").first()).toBeVisible();
    await expect(page.getByText("1 medidas registradas")).toBeVisible();
    const [creada] = await medidas(proyecto, "organizational", ev.id);
    expect(creada.status).toBe("PENDING");
    await marcarYCapturar(
      info,
      page,
      "2. Queda registrada en el plan de acción",
      page.getByText("Capacitar").first(),
      page.getByText("1 medidas registradas")
    );
    await page.getByText("Capacitar").first().click();
    const estado = page.getByRole("dialog").getByText("Por ejecutar").first();
    await expect(estado).toBeVisible();
    await marcarYCapturar(info, page, "3. Su estado es Por ejecutar", estado);
  });

  test("CP-32.2.1 Una medida para un indicador con nota 8 se rechaza con 422", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    const ev = await proyecto.crearEvaluacion("organizational", perfil.id);
    const kpi = primero(ev);
    await proyecto.calificar("organizational", ev.id, [
      { indicador: kpi, nota: 8 },
    ]);
    const r = await proyecto.pedir(
      "POST",
      `/assessments/organizational/evaluations/${ev.id}/measures`,
      {
        indicatorId: kpi.id,
        name: "No corresponde",
        responsible: "Gerencia",
        startDate: "2027-01-11",
        endDate: "2027-02-11",
      },
      tokenEvaluador
    );
    expect(r.status).toBe(422);
    await ficha(info, page, "El servidor responde 422", {
      llamadas: [
        llamada(
          "El evaluador crea una medida para un KPI con nota 8",
          "POST /assessments/organizational/evaluations/…/measures",
          r,
          { indicador: kpi.code, name: "No corresponde" }
        ),
      ],
    });
    await entrar(
      page,
      evaluador,
      `/assessments/organizational/${ev.id}/summary`
    );
    await expect(page.getByText("1 / 73")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Planificar medida" })
    ).toHaveCount(0);
    await marcarYCapturar(
      info,
      page,
      "Con nota 8 no hay KPI críticos ni botón para planificar una medida",
      page
        .getByText("KPI Críticos", { exact: true })
        .first()
        .locator("xpath=../..")
    );
  });

  test("CP-32.2.2 La fecha de fin anterior a la de inicio se rechaza con 400", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    const ev = await proyecto.crearEvaluacion("organizational", perfil.id);
    const kpi = primero(ev);
    await proyecto.calificar("organizational", ev.id, [
      { indicador: kpi, nota: 4 },
    ]);
    const r = await proyecto.pedir(
      "POST",
      `/assessments/organizational/evaluations/${ev.id}/measures`,
      {
        indicatorId: kpi.id,
        name: "Fechas cruzadas",
        responsible: "Gerencia",
        startDate: "2027-03-11",
        endDate: "2027-01-11",
      },
      tokenEvaluador
    );
    expect(r.status).toBe(400);
    await ficha(info, page, "El servidor responde 400", {
      llamadas: [
        llamada(
          "El evaluador crea una medida que termina antes de empezar",
          "POST /assessments/organizational/evaluations/…/measures",
          r,
          { startDate: "2027-03-11", endDate: "2027-01-11" }
        ),
      ],
    });
    await entrar(
      page,
      evaluador,
      `/assessments/organizational/${ev.id}/summary`
    );
    const d = await abrirPlanificar(page, kpi.name);
    await d.getByPlaceholder("Nombre corto de la medida").fill("Cruzada");
    await d.getByPlaceholder("¿Qué se va a hacer").fill("Con fechas cruzadas");
    await d.getByPlaceholder("Cargo o persona responsable").fill("Gerencia");
    await d.locator('input[type="date"]').nth(0).fill("2027-03-11");
    await d.locator('input[type="date"]').nth(1).fill("2027-01-11");
    await d.getByRole("button", { name: "Crear medida" }).click();
    await expect(
      d.getByText("la fecha fin no puede ser anterior al inicio")
    ).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "La pantalla avisa y no crea la medida",
      d.getByText("la fecha fin no puede ser anterior al inicio")
    );
    expect(await medidas(proyecto, "organizational", ev.id)).toHaveLength(0);
  });
});

test("CP-33.1.1 · CP-33.1.2 · CP-33.1.3 El estado se calcula a partir del avance", async ({
  page,
  proyecto,
  evaluador,
  tokenEvaluador,
}, info) => {
  const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
  const ev = await proyecto.crearEvaluacion("organizational", perfil.id);
  const kpi = primero(ev);
  await proyecto.calificar("organizational", ev.id, [
    { indicador: kpi, nota: 4 },
  ]);
  await proyecto.pedir(
    "POST",
    `/assessments/organizational/evaluations/${ev.id}/measures`,
    {
      indicatorId: kpi.id,
      name: "Medida con avance",
      description: "Detalle",
      responsible: "Gerencia",
      startDate: "2026-12-01",
      endDate: "2027-02-11",
    },
    tokenEvaluador
  );
  await entrar(
    page,
    evaluador,
    `/assessments/organizational/${ev.id}/action-plan`
  );
  await expect(page.getByText("1 medidas registradas")).toBeVisible();
  const registrar = async (avance: string, nota: string) => {
    await page.getByText("Medida con avance").first().click();
    const d = page.getByRole("dialog");
    await d.getByLabel("Avance").fill(avance);
    if (avance === "100") {
      await d.getByPlaceholder(/^Describe/).fill("");
      await expect(
        d.getByText("Para concluir la medida, describe qué se implementó.")
      ).toBeVisible();
      await expect(
        d.getByRole("button", { name: "Guardar avance" })
      ).toBeDisabled();
    }
    await d.getByPlaceholder(/^Describe/).fill(nota);
    await d.getByRole("button", { name: "Guardar avance" }).click();
    await expect(d).toBeHidden();
  };
  const estado = async () =>
    (await medidas(proyecto, "organizational", ev.id))[0].status;
  const mostrar = async (avance: number, etiqueta: string) => {
    await page.getByText("Medida con avance").first().click();
    const d = page.getByRole("dialog");
    await expect(d.getByLabel("Avance")).toHaveValue(String(avance));
    const visible = d.getByText(etiqueta, { exact: true }).first();
    await expect(visible).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      `Avance ${avance} %: ${etiqueta}`,
      visible
    );
    await page.keyboard.press("Escape");
    await expect(d).toBeHidden();
  };
  const vistos: Record<string, string> = { "0": await estado() };
  await mostrar(0, "Por ejecutar");
  await registrar("40", "Se contrató a la capacitadora");
  await expect(page.getByText("40%").first()).toBeVisible();
  vistos["40"] = await estado();
  await mostrar(40, "En ejecución");
  await registrar("100", "Se capacitó a todo el personal");
  await expect(page.getByText("100%").first()).toBeVisible();
  vistos["100"] = await estado();
  await mostrar(100, "Concluida");
  await adjuntar(info, "estado por avance", vistos);
  expect(vistos).toEqual({
    "0": "PENDING",
    "40": "IN_PROGRESS",
    "100": "DONE",
  });
});

test.describe("HU-34 Consultar el registro de auditoría", () => {
  test("CP-34.1 · CP-34.2 Cada cambio queda en la auditoría y se consulta por páginas", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    const ev = await proyecto.crearEvaluacion("organizational", perfil.id);
    const kpi = primero(ev);
    await entrar(page, evaluador, `/assessments/organizational/${ev.id}`);
    await calificarEnPantalla(page, kpi.name, 6, "Cambio auditado");
    expect((await guardar(page)).status()).toBe(200);
    await marcarYCapturar(
      info,
      page,
      "El evaluador guarda una calificación",
      filaKpi(page, kpi.name)
    );
    for (let nota = 1; nota <= 6; nota += 1) {
      await proyecto.calificar(
        "organizational",
        ev.id,
        [{ indicador: kpi, nota }],
        tokenEvaluador
      );
    }
    const pagina = async (n: number) =>
      (await proyecto.pedir("GET", `/activity-logs?page=${n}&limit=3`)).body;
    const una = await pagina(1);
    const dos = await pagina(2);
    const filas = (x: any) => (x.items ?? x.data ?? x) as any[];
    await adjuntar(info, "página 1", una);
    await adjuntar(info, "página 2", dos);
    expect(filas(una)).toHaveLength(3);
    expect(JSON.stringify(filas(una)[0])).toContain(evaluador.id);
    const fechas = [...filas(una), ...filas(dos)].map((f) =>
      Date.parse(f.createdAt ?? f.timestamp)
    );
    expect(fechas.every((f) => Number.isFinite(f))).toBe(true);
    expect([...fechas].sort((a, b) => b - a)).toEqual(fechas);
    const ids = [...filas(una), ...filas(dos)].map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    const enTabla = (x: unknown, n: number) =>
      filas(x).map((f) => [
        n,
        new Date(f.createdAt).toLocaleString("es-EC", {
          timeZone: "America/Guayaquil",
          dateStyle: "short",
          timeStyle: "medium",
        }),
        f.createdBy.name,
        f.type === "assessment-response.upsert"
          ? "Calificación guardada"
          : f.type,
      ]);
    await ficha(info, page, "Auditoría consultada por el administrador", {
      columnas: ["Página", "Fecha", "Autor", "Cambio"],
      filas: [...enTabla(una, 1), ...enTabla(dos, 2)],
      nota: `Se piden 3 cambios por página. ${evaluador.nombre} guardó 7 calificaciones. La plataforma no tiene una pantalla de auditoría: se consulta en el servidor.`,
    });
  });
});

test.describe("HU-37 y HU-38 Umbral de riesgo", () => {
  test("CP-38.1.1 · CP-37.1.1 · CP-37.1.2 El administrador fija el umbral de Ecuador y los riesgos se clasifican con él", async ({
    page,
    tokenSuperadmin,
  }, info) => {
    const p = await Proyecto.crear(tokenSuperadmin, "umbral");
    const perfil = await p.crearPerfil({ country: "EC" });
    await entrar(page, p.admin, "/assessments/risk/admin");
    await page.locator("#risk-country").fill("EC");
    await page.locator("#risk-threshold").fill("6");
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page.getByText("Parámetro guardado").first()).toBeVisible();
    await expect(page.getByRole("row").filter({ hasText: "EC" })).toContainText(
      "6"
    );
    await page.reload();
    await marcarYCapturar(
      info,
      page,
      "1. El umbral de Ecuador queda guardado en 6",
      page.getByRole("row").filter({ hasText: "EC" })
    );
    const auditoria = await p.pedir("GET", "/activity-logs?limit=20");
    expect(JSON.stringify(auditoria.body)).toMatch(/risk|threshold|umbral/i);
    await adjuntar(info, "auditoría", auditoria.body);
    const cambio = auditoria.body.items.find((x: { type: string }) =>
      /risk|threshold|umbral/i.test(x.type)
    );
    await ficha(info, page, "El cambio del umbral queda en la auditoría", {
      columnas: ["Fecha", "Autor", "Cambio", "Datos"],
      filas: [
        [
          new Date(cambio.createdAt).toLocaleString("es-EC", {
            timeZone: "America/Guayaquil",
            dateStyle: "short",
            timeStyle: "medium",
          }),
          cambio.createdBy.name,
          cambio.type,
          `País ${cambio.dataPreview.country}, umbral ${cambio.dataPreview.riskThreshold}`,
        ],
      ],
    });

    const ev = await p.crearEvaluacion("risk", perfil.id);
    const [a, b] = ev.template.sections[0].indicators;
    await page.goto(`/assessments/risk/${ev.id}`);
    await calificarEnPantalla(page, a.name, 7, "Nota 7", "Leve");
    await calificarEnPantalla(page, b.name, 6, "Nota 6", "Alto");
    expect((await guardar(page)).status()).toBe(200);
    await page.goto(`/assessments/risk/${ev.id}/principle/1`);
    await expect(
      page.getByText("Despreciable", { exact: true }).first()
    ).toBeVisible();
    await expect(
      page.getByText("No despreciable", { exact: true }).first()
    ).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "2. Con umbral 6, la nota 7 es Despreciable y la nota 6 No despreciable",
      page.getByText("Despreciable", { exact: true }).first(),
      page.getByText("No despreciable", { exact: true }).first()
    );
    const leida = JSON.stringify(await p.leerEvaluacion("risk", ev.id));
    await info.attach("evaluación de riesgos", { body: leida });
  });

  test("CP-37.1.3 Sin umbral propio se usa el de la plantilla", async ({
    page,
    tokenSuperadmin,
  }, info) => {
    const p = await Proyecto.crear(tokenSuperadmin, "sinumbral");
    const perfil = await p.crearPerfil({ country: "PE" });
    const ev = await p.crearEvaluacion("risk", perfil.id);
    const [a] = ev.template.sections[0].indicators;
    await entrar(page, p.admin, `/assessments/risk/${ev.id}`);
    await calificarEnPantalla(page, a.name, 6, "Nota 6", "Leve");
    expect((await guardar(page)).status()).toBe(200);
    await page.goto(`/assessments/risk/${ev.id}/principle/1`);
    await expect(
      page.getByText("Despreciable", { exact: true }).first()
    ).toBeVisible();
    await expect(
      page.getByText("No despreciable", { exact: true })
    ).toHaveCount(0);
    await marcarYCapturar(
      info,
      page,
      "Perú no tiene umbral propio: con el de la plantilla (5), la nota 6 es Despreciable",
      page.getByText("Despreciable", { exact: true }).first()
    );
  });

  test("CP-38.1.2 El evaluador no configura el umbral", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const r = await proyecto.pedir(
      "PUT",
      "/assessments/risk/country-params",
      { country: "EC", riskThreshold: 6 },
      tokenEvaluador
    );
    expect(r.status).toBe(403);
    await entrar(page, evaluador, "/assessments/risk/admin");
    await expect(page.locator("#risk-threshold")).toHaveCount(0);
    await ficha(info, page, "El servidor responde 403", {
      llamadas: [
        llamada(
          "El evaluador fija el umbral de Ecuador",
          "PUT /assessments/risk/country-params",
          r,
          { country: "EC", riskThreshold: 6 }
        ),
      ],
    });
    await marcarYCapturar(
      info,
      page,
      "La pantalla del umbral avisa que no tiene permiso",
      page.getByText(/Solo un administrador/)
    );
  });

  test("CP-38.2 Umbrales inválidos se rechazan", async ({
    page,
    tokenSuperadmin,
  }, info) => {
    const p = await Proyecto.crear(tokenSuperadmin, "invalido");
    const rechazos = [];
    for (const riskThreshold of [0, 11]) {
      const r = await p.pedir("PUT", "/assessments/risk/country-params", {
        country: "EC",
        riskThreshold,
      });
      expect(r.status).toBe(400);
      rechazos.push(
        llamada(
          `El administrador fija el umbral en ${riskThreshold}`,
          "PUT /assessments/risk/country-params",
          r,
          { country: "EC", riskThreshold }
        )
      );
    }
    await ficha(info, page, "El servidor responde 400", { llamadas: rechazos });
    await entrar(page, p.admin, "/assessments/risk/admin");
    await page.locator("#risk-country").fill("EC");
    await page.locator("#risk-threshold").fill("11");
    await expect(
      page.getByRole("button", { name: "Guardar", exact: true })
    ).toBeDisabled();
    await marcarYCapturar(
      info,
      page,
      "Con 11, el botón Guardar queda desactivado",
      page.locator("#risk-threshold"),
      page.getByRole("button", { name: "Guardar", exact: true })
    );
  });
});

test.describe("HU-40 Planificar la mitigación con cronograma", () => {
  test("CP-40.1 Solo se mitigan riesgos no despreciables", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil(
      { country: "PE" },
      tokenEvaluador
    );
    const ev = await proyecto.crearEvaluacion("risk", perfil.id);
    await proyecto.calificar("risk", ev.id, [
      { indicador: primero(ev), nota: 9 },
    ]);
    const riesgos = await proyecto.pedir(
      "GET",
      `/assessments/risk/evaluations/${ev.id}/risks`
    );
    const [riesgo] = riesgos.body;
    expect(riesgo.class).toBe("NEGLIGIBLE");
    const r = await pedir(
      "POST",
      `/${proyecto.id}/assessments/risk/risks/${riesgo.id}/measures`,
      {
        token: tokenEvaluador,
        cuerpo: {
          description: "No corresponde",
          responsible: "Gerencia",
          startWeek: "2026-10-05",
          durationDays: 14,
        },
      }
    );
    expect(r.status).toBe(422);
    await ficha(info, page, "El servidor responde 422", {
      llamadas: [
        llamada(
          "El evaluador crea una medida para un riesgo despreciable",
          "POST /assessments/risk/risks/…/measures",
          r,
          { description: "No corresponde", durationDays: 14 }
        ),
      ],
    });
    await entrar(page, evaluador, `/assessments/risk/${ev.id}/principle/1`);
    await marcarYCapturar(
      info,
      page,
      "1. El riesgo está clasificado como Despreciable",
      page.getByText("Despreciable", { exact: true }).first()
    );
    await page.goto(`/assessments/risk/${ev.id}/mitigation`);
    await expect(
      page
        .getByText("0 riesgos no despreciables")
        .or(page.getByText("0").first())
        .first()
    ).toBeVisible();
    await expect(
      page.getByText("No hay medidas para mostrar en el cronograma.")
    ).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "2. El plan de mitigación no tiene riesgos ni medidas"
    );
  });

  test("CP-40.2 La fecha de fin se calcula sola", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil(
      { country: "PE" },
      tokenEvaluador
    );
    const ev = await proyecto.crearEvaluacion("risk", perfil.id);
    const kpi = primero(ev);
    await proyecto.calificar("risk", ev.id, [{ indicador: kpi, nota: 3 }]);
    await entrar(page, evaluador, `/assessments/risk/${ev.id}/summary`);
    const d = await abrirPlanificar(page, kpi.name);
    await d
      .getByPlaceholder("¿Qué se va a hacer")
      .fill("Regularizar los títulos de propiedad");
    await d.getByPlaceholder("Cargo o persona responsable").fill("Legal");
    await d.locator('input[type="date"]').fill("2026-10-05");
    await campo(d, "Duración (días)").fill("14");
    await marcarYCapturar(
      info,
      page,
      "1. Inicio el 5 de octubre y duración de 14 días"
    );
    const creada = page.waitForResponse(
      (r) => r.url().endsWith("/measures") && r.request().method() === "POST"
    );
    await d.getByRole("button", { name: "Crear medida" }).click();
    const r = await creada;
    expect(r.status()).toBe(201);
    const medida = await r.json();
    await adjuntar(info, "medida", medida);
    expect(String(medida.endDate)).toContain("2026-10-19");
    await page.goto(`/assessments/risk/${ev.id}/mitigation`);
    const gantt = page.getByTestId("gantt-chart");
    await expect(gantt).toContainText("Regularizar los títulos");
    await marcarYCapturar(
      info,
      page,
      "2. La medida aparece en el cronograma",
      gantt
    );
    await ficha(info, page, "El fin lo calcula el servidor", {
      columnas: ["Dato", "Valor"],
      filas: [
        ["Inicio enviado", "2026-10-05"],
        ["Duración enviada", "14 días"],
        ["Fin calculado", String(medida.endDate).slice(0, 10)],
      ],
    });
  });
});
