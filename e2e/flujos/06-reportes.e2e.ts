import { filasDeHoja, partes, textos } from "../apoyo/archivos";
import { pedir, Proyecto, unico, type Herramienta } from "../apoyo/api";
import {
  adjuntar,
  entrar,
  expect,
  ficha,
  llamada,
  marcarYCapturar,
  test,
} from "../apoyo/base";

type Pagina = import("@playwright/test").Page;

async function medida(
  p: Proyecto,
  herramienta: Herramienta,
  evaluacionId: string,
  nombre: string
) {
  const ev = await p.leerEvaluacion(herramienta, evaluacionId);
  const r = await p.pedir(
    "POST",
    `/assessments/${herramienta}/evaluations/${evaluacionId}/measures`,
    {
      indicatorId: ev.template.sections[0].indicators[0].id,
      name: nombre,
      responsible: "Gerencia",
      startDate: "2026-12-01",
      endDate: "2027-02-15",
    }
  );
  expect(r.status, JSON.stringify(r.body)).toBe(201);
}

const unaCritica = (_: unknown, i: number) => (i === 0 ? 3 : 8);

async function conSegundaEvaluacion(p: Proyecto, perfilId: string, i: number) {
  const lista = await p.pedir<{ id: string; profileId: string }[]>(
    "GET",
    "/assessments/organizational/evaluations"
  );
  const previa = lista.body.find((e) => e.profileId === perfilId)!;
  const leida = (await p.leerEvaluacion("organizational", previa.id)) as any;
  const criticos = leida.responses
    .filter((r: { score: number }) => r.score <= 5)
    .map((r: { indicatorId: string }) => r.indicatorId) as string[];
  const conMedida = criticos.slice(0, 6);
  for (const [k, indicatorId] of conMedida.entries()) {
    const creada = await p.pedir(
      "POST",
      `/assessments/organizational/evaluations/${previa.id}/measures`,
      {
        indicatorId,
        name: `Medida ${k + 1}`,
        responsible: "Gerencia",
        startDate: "2026-10-05",
        endDate: "2026-11-30",
      }
    );
    expect(creada.status, JSON.stringify(creada.body)).toBe(201);
    const avance = await p.pedir(
      "PATCH",
      `/assessments/organizational/measures/${creada.body.id}`,
      k < 3
        ? { progressPct: 100, appliedImprovements: "Se implementó" }
        : { progressPct: 50 }
    );
    expect(avance.status, JSON.stringify(avance.body)).toBe(200);
  }
  const antes = new Map<string, number>(
    leida.responses.map((r: { indicatorId: string; score: number }) => [
      r.indicatorId,
      r.score,
    ])
  );
  await p.evaluacionCompletada("organizational", perfilId, (indicador) => {
    const nota = antes.get(indicador.id) ?? 6;
    const orden = conMedida.indexOf(indicador.id);
    if (orden < 0) return nota;
    return Math.min(10, nota + (orden < 3 ? 3 : 1) + (i % 2));
  });
}

async function exportar(
  page: Pagina,
  alcance: string,
  alElegir?: () => Promise<void>
) {
  await page.getByRole("button", { name: "Exportar Reporte" }).click();
  await page.locator(`#gantt-scope-${alcance}`).click();
  await alElegir?.();
  const descarga = page.waitForEvent("download", { timeout: 60_000 });
  await page.getByRole("button", { name: "Generar reporte" }).click();
  const archivo = await descarga;
  const ruta = (await archivo.path())!;
  expect(archivo.suggestedFilename()).toMatch(/\.pptx$/);
  const diapositivas = [
    ...partes(ruta, "ppt/_rels/presentation.xml.rels").matchAll(
      /Target="slides\/(slide\d+\.xml)"/g
    ),
  ].map((m) => textos(partes(ruta, `ppt/slides/${m[1]}`)));
  const cronogramas = diapositivas.filter((d) =>
    d.some((t) => /^(Cronograma del|Plan de Acción Consolidado)/.test(t))
  );
  expect(cronogramas.length).toBeGreaterThan(0);
  return {
    ruta,
    textos: textos(partes(ruta, "ppt/slides/slide*.xml")),
    cronograma: cronogramas.flatMap((d) =>
      d.slice(d.indexOf("PLAN DE ACCIÓN") + 1, d.indexOf("Hoy"))
    ),
  };
}

test("CP-35.1 La matriz se exporta en hoja de cálculo", async ({
  page,
  proyecto,
  evaluador,
  tokenEvaluador,
}, info) => {
  const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
  const ev = await proyecto.evaluacionCompletada("organizational", perfil.id);
  await entrar(page, evaluador, `/assessments/organizational/${ev.id}/summary`);
  const boton = page.getByRole("button", { name: "Exportar Excel" });
  await marcarYCapturar(info, page, "Botón Exportar Excel", boton);
  const descarga = page.waitForEvent("download");
  await boton.click();
  const archivo = await descarga;
  expect(archivo.suggestedFilename()).toMatch(/\.xlsx$/);
  const ruta = (await archivo.path())!;
  await info.attach(archivo.suggestedFilename(), { path: ruta });
  const contenido = partes(ruta, "xl/*.xml").concat(
    partes(ruta, "xl/worksheets/*.xml")
  );
  const indicadores = ev.template.sections.flatMap((s) => s.indicators);
  const faltan = indicadores.filter(
    (i) => !contenido.includes(`Observación del ${i.code}`)
  );
  expect(faltan.map((i) => i.code)).toEqual([]);
  const hoja = filasDeHoja(ruta, 2);
  const cabecera = hoja.findIndex((fila) =>
    fila.some((c) => /observaci/i.test(c))
  );
  const deIndicadores = hoja.filter((fila) =>
    fila.some((c) => c.startsWith("Observación del KPI"))
  );
  expect(deIndicadores).toHaveLength(indicadores.length);
  await ficha(info, page, "Contenido de la hoja de cálculo descargada", {
    columnas: hoja[cabecera],
    filas: deIndicadores.slice(0, 12),
    nota: `Se muestran 12 de las ${deIndicadores.length} filas. El archivo completo está adjunto.`,
  });
});

test.describe("HU-46 Comparar las evaluaciones en el historial", () => {
  test("CP-46.1 El historial compara dimensión por dimensión", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    await proyecto.evaluacionCompletada("capacity", perfil.id, () => 6);
    const ev = await proyecto.evaluacionCompletada(
      "capacity",
      perfil.id,
      (_, i, s) => (s.number === 1 && i < 5 ? 7 : 8)
    );
    await entrar(page, evaluador, `/assessments/capacity/${ev.id}/summary`);
    const tabla = page
      .getByRole("table")
      .filter({ has: page.getByText("Variación") });
    await tabla.scrollIntoViewIfNeeded();
    for (const s of ev.template.sections) {
      const celdas = await tabla
        .getByRole("row")
        .filter({ hasText: s.name })
        .getByRole("cell")
        .allInnerTexts();
      const numeros = celdas
        .slice(1)
        .map((c) => Number(c.replace(/[^\d.-]/g, "")));
      expect(numeros).toHaveLength(3);
      expect(numeros[2]).toBeCloseTo(numeros[1] - numeros[0], 5);
    }
    await marcarYCapturar(
      info,
      page,
      "Cada área en las dos fechas, con su variación",
      tabla
    );
  });

  test("CP-46.2 Sin evaluaciones completadas se ofrece empezar", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    const ev = await proyecto.crearEvaluacion("capacity", perfil.id);
    await entrar(page, evaluador, `/assessments/capacity/${ev.id}/summary`);
    await expect(
      page.getByText("Todavía no hay ninguna evaluación completada")
    ).toBeVisible();
    const empezar = page.getByRole("button", {
      name: /tomar (la )?evaluación/i,
    });
    await expect(empezar).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "Mensaje vacío con la opción de tomar la evaluación",
      empezar,
      page.getByText("Todavía no hay ninguna evaluación completada")
    );
  });
});

test.describe("HU-45 Consultar la analítica del conjunto", () => {
  test("CP-45.1 La analítica está disponible", async ({
    page,
    tokenSuperadmin,
  }, info) => {
    test.setTimeout(120_000);
    const p = await Proyecto.crear(tokenSuperadmin, "analitica");
    for (let i = 0; i < 4; i += 1) {
      const perfil = await p.crearPerfil({
        country: i % 2 === 0 ? "EC" : "CO",
      });
      for (const h of ["organizational", "capacity", "risk"] as Herramienta[]) {
        await p.evaluacionCompletada(
          h,
          perfil.id,
          (_, k, s) => 3 + ((k + i * 2 + s.number) % 7)
        );
      }
      await conSegundaEvaluacion(p, perfil.id, i);
    }
    await page.setViewportSize({ width: 1440, height: 1700 });
    await entrar(page, p.admin, "/assessments/analytics");
    for (const [pestana, titulo] of [
      ["Panorama", /Panorama general/],
      ["Brechas sistémicas", /Brechas/],
      ["Correlaciones", /Correlaci/],
      ["Segmentos", /Segment/],
      ["Efectividad", /Efectividad/],
      ["Tipologías", /Tipolog/],
      ["Simulador", /Simulador/],
    ] as const) {
      await page
        .getByRole("button", { name: pestana, exact: true })
        .first()
        .click();
      await expect(
        page.getByRole("heading", { name: titulo }).first()
      ).toBeVisible();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(2_500);
      if (pestana === "Efectividad") {
        await expect(
          page.getByText(/Todavía no hay organizaciones/)
        ).toHaveCount(0);
      }
      await marcarYCapturar(info, page, pestana);
    }
  });

  test("CP-45.2.1 Comparar una organización inexistente responde 404", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const r = await proyecto.pedir(
      "GET",
      "/assessments/analytics/benchmark/no-existe",
      undefined,
      tokenEvaluador
    );
    expect(r.status).toBe(404);
    await ficha(info, page, "El servidor responde 404", {
      llamadas: [
        llamada(
          "Se pide la comparación de una organización inexistente",
          "GET /assessments/analytics/benchmark/no-existe",
          r
        ),
      ],
    });
    await entrar(page, evaluador, "/assessments/analytics");
    await expect(
      page.getByRole("heading", { name: "Analítica de datos" })
    ).toBeVisible();
  });

  test("CP-45.2.2 Un filtro no permitido responde 400", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const rechazos = [];
    for (const consulta of ["segments?by=color", "gaps?tool=OTRA"]) {
      const r = await proyecto.pedir(
        "GET",
        `/assessments/analytics/${consulta}`,
        undefined,
        tokenEvaluador
      );
      expect(r.status).toBe(400);
      rechazos.push(
        llamada(
          "Se pide un filtro con un valor no permitido",
          `GET /assessments/analytics/${consulta}`,
          r
        )
      );
    }
    await ficha(info, page, "El servidor responde 400", { llamadas: rechazos });
    await entrar(page, evaluador, "/assessments/analytics");
    await expect(
      page.getByRole("heading", { name: "Analítica de datos" })
    ).toBeVisible();
  });
});

test.describe("HU-47 Exportar el reporte ejecutivo en presentación", () => {
  test("CP-47.1.1 · CP-47.1.2 · CP-47.1.3 · CP-47.3 El cronograma tiene el alcance elegido", async ({
    page,
    tokenSuperadmin,
  }, info) => {
    test.setTimeout(180_000);
    const p = await Proyecto.crear(tokenSuperadmin, "reporte");
    const una = await p.crearPerfil();
    const larga = await p.crearPerfil({
      name: `Asociación de productores agroecológicos de la cordillera oriental y sus comunidades ${unico("larga")}`,
    });
    const org = await p.evaluacionCompletada(
      "organizational",
      una.id,
      unaCritica
    );
    const cap = await p.evaluacionCompletada("capacity", una.id, unaCritica);
    const suya = await p.evaluacionCompletada(
      "organizational",
      larga.id,
      unaCritica
    );
    await medida(p, "organizational", org.id, "Medida organizativa propia");
    await medida(p, "capacity", cap.id, "Medida de capacidades ajena");
    for (const n of [1, 2, 3]) {
      await medida(p, "organizational", suya.id, `Medida larga ${n}`);
    }
    await entrar(
      page,
      p.admin,
      `/assessments/organizational/${org.id}/summary`
    );

    const tool = await exportar(page, "tool", () =>
      marcarYCapturar(
        info,
        page,
        "1. Alcance herramienta",
        page.locator("#gantt-scope-tool").locator("xpath=..")
      )
    );
    await info.attach("reporte-herramienta.pptx", { path: tool.ruta });
    const t1 = tool.textos.join(" | ");
    expect(t1).toContain("Medida organizativa propia");
    expect(t1).not.toContain("Medida de capacidades ajena");

    await page.reload();
    const organisation = await exportar(page, "organisation", () =>
      marcarYCapturar(
        info,
        page,
        "2. Alcance organización",
        page.locator("#gantt-scope-organisation").locator("xpath=..")
      )
    );
    await info.attach("reporte-organizacion.pptx", { path: organisation.ruta });
    const t2 = organisation.textos.join(" | ");
    expect(t2).toMatch(/Capacidades/);
    expect(t2).toMatch(/1 medida/);
    expect(t2).not.toContain("cordillera");

    await page.reload();
    const project = await exportar(page, "project", () =>
      marcarYCapturar(
        info,
        page,
        "3. Alcance proyecto",
        page.locator("#gantt-scope-project").locator("xpath=..")
      )
    );
    await info.attach("reporte-proyecto.pptx", { path: project.ruta });
    const posicion = project.textos.findLastIndex((t) =>
      t.includes("Asociación de productores")
    );
    const etiqueta = project.textos.slice(posicion, posicion + 2).join(" ");
    await adjuntar(info, "etiqueta larga", etiqueta);
    expect(etiqueta).toMatch(/3 medidas$/);
    expect(etiqueta).not.toContain(larga.name);
    await ficha(
      info,
      page,
      "Textos del cronograma en cada presentación descargada",
      {
        columnas: ["Alcance", "Textos de la diapositiva del cronograma"],
        filas: [
          ["Herramienta", tool.cronograma.join(" · ")],
          ["Organización", organisation.cronograma.join(" · ")],
          ["Proyecto", project.cronograma.join(" · ")],
        ],
        nota: `El nombre largo tiene ${larga.name.length} caracteres; su etiqueta se recorta y queda: «${etiqueta}». Las tres presentaciones están adjuntas.`,
      }
    );
  });

  test("CP-47.2.1 · CP-47.2.2 · CP-47.2.3 Los velocímetros usan la escala de colores", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    const ev = await proyecto.evaluacionCompletada(
      "capacity",
      perfil.id,
      (_, i, s) => (s.number === 1 ? 4 : s.number === 2 ? 6 : i % 2 ? 9 : 8)
    );
    await entrar(page, evaluador, `/assessments/capacity/${ev.id}/summary`);
    const colores: Record<string, string> = {};
    const velocimetros = [];
    for (const [numero, valor] of [
      ["1", "4.0"],
      ["2", "6.0"],
      ["4", "8.5"],
    ]) {
      const seccion = ev.template.sections.find(
        (s) => s.number === Number(numero)
      )!;
      const tarjeta = page
        .locator("div")
        .filter({ has: page.getByText(`${numero}. ${seccion.name}`) })
        .filter({ has: page.getByRole("img", { name: valor }) })
        .last();
      const numeroVisible = tarjeta.getByText(valor, { exact: true }).last();
      await expect(numeroVisible).toBeVisible();
      velocimetros.push(tarjeta);
      colores[valor] = await numeroVisible.evaluate(
        (e) => getComputedStyle(e).color || getComputedStyle(e).fill
      );
    }
    await adjuntar(info, "colores", colores);
    const rgb = (c: string) => c.match(/\d+/g)!.slice(0, 3).map(Number);
    const [r1, g1] = rgb(colores["4.0"]);
    const [r2, g2, b2] = rgb(colores["6.0"]);
    const [r3, g3] = rgb(colores["8.5"]);
    expect(r1).toBeGreaterThan(g1 + 60);
    expect(r2).toBeGreaterThan(b2 + 60);
    expect(g2).toBeGreaterThan(b2 + 40);
    expect(g3).toBeGreaterThan(r3);
    await marcarYCapturar(
      info,
      page,
      "Agujas en rojo (4.0), amarillo (6.0) y verde (8.5)",
      ...velocimetros
    );
    const reporte = await exportar(page, "tool");
    await info.attach("reporte-velocimetros.pptx", { path: reporte.ruta });
  });
});

test("CP-00.1 Panel consolidado: muestra y exporta las organizaciones del proyecto", async ({
  page,
  proyecto,
}, info) => {
  const perfil = await proyecto.crearPerfil();
  await proyecto.evaluacionCompletada("capacity", perfil.id, () => 7);
  await entrar(page, proyecto.admin, "/assessments/dashboard");
  await expect(page.getByText(perfil.name).first()).toBeVisible();
  await marcarYCapturar(
    info,
    page,
    "El panel muestra la organización evaluada",
    page.getByText(perfil.name).first()
  );
  const r = await pedir("GET", `/${proyecto.id}/assessments/dashboard/export`, {
    token: proyecto.token,
  });
  expect(r.status).toBe(200);
});
