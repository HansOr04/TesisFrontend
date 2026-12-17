import { pedir, type Evaluacion, type Herramienta } from "../apoyo/api";
import {
  abrirHerramienta,
  adjuntar,
  calificarEnPantalla,
  completarEnPantalla,
  entrar,
  expect,
  ficha,
  filaKpi,
  guardar,
  llamada,
  marcarYCapturar,
  test,
} from "../apoyo/base";

const kpiCriticos = (page: import("@playwright/test").Page) =>
  page
    .getByText("KPI Críticos", { exact: true })
    .first()
    .locator("xpath=../..");

const primero = (ev: Evaluacion) => ev.template.sections[0].indicators[0];

test.describe("HU-29 Calificar un indicador de la herramienta organizativa", () => {
  test("CP-29.1 La calificación se guarda y actualiza el puntaje", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    await entrar(page, evaluador);
    const id = await abrirHerramienta(page, perfil.name, "Organizativa");
    await expect(page.getByText("Borrador", { exact: true })).toBeVisible();
    const ev = await proyecto.leerEvaluacion("organizational", id);
    const kpi = primero(ev);
    await calificarEnPantalla(page, kpi.name, 7, "Dos técnicos certificados");
    const r = await guardar(page);
    expect(r.status()).toBe(200);
    await expect(page.getByText("En Progreso", { exact: true })).toBeVisible();
    await expect(page.getByText("1 / 73")).toBeVisible();
    await expect(page.getByText("7.0").first()).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "1. Al guardar pasa a En Progreso y sube el puntaje de la dimensión",
      page.getByText("7.0").first(),
      page.getByText("En Progreso", { exact: true }),
      page.getByText("1 / 73")
    );
    const despues = (await proyecto.leerEvaluacion(
      "organizational",
      id
    )) as any;
    const guardada = (despues.responses as any[]).find(
      (x) => x.indicatorId === kpi.id
    );
    expect(guardada.score).toBe(7);
    expect(guardada.observation).toBe("Dos técnicos certificados");
    expect(JSON.stringify(guardada)).toContain(evaluador.id);
    await adjuntar(info, "calificación guardada", guardada);
    await page.reload();
    await filaKpi(page, kpi.name).getByText(kpi.name, { exact: true }).click();
    await expect(
      filaKpi(page, kpi.name).getByPlaceholder("Justifica la calificación")
    ).toHaveValue("Dos técnicos certificados");
    await marcarYCapturar(
      info,
      page,
      "2. Al recargar siguen la nota 7 y la observación",
      filaKpi(page, kpi.name)
    );
    await ficha(info, page, "La calificación queda guardada con su autor", {
      columnas: ["Dato", "Valor guardado"],
      filas: [
        ["Indicador", `${kpi.code} ${kpi.name}`],
        ["Nota", guardada.score],
        ["Observación", guardada.observation],
        ["Autor", evaluador.nombre],
      ],
      nota: "El autor se comprobó comparando el identificador guardado con el de la persona que calificó.",
    });
  });

  for (const [codigo, entrada, nota, observacion] of [
    ["CP-29.2.1", "nota 0", 0, "Con evidencia"],
    ["CP-29.2.2", "nota 11", 11, "Con evidencia"],
    ["CP-29.2.3", "nota 7.5", 7.5, "Con evidencia"],
    ["CP-29.2.4", "una observación vacía", 7, ""],
  ] as const) {
    test(`${codigo} Se rechaza ${entrada} con 400`, async ({
      page,
      proyecto,
      evaluador,
      tokenEvaluador,
    }, info) => {
      const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
      const ev = await proyecto.crearEvaluacion("organizational", perfil.id);
      const kpi = primero(ev);
      const r = await proyecto.pedir(
        "PUT",
        `/assessments/organizational/evaluations/${ev.id}/responses`,
        {
          responses: [
            { indicatorId: kpi.id, score: nota, observation: observacion },
          ],
        },
        tokenEvaluador
      );
      expect(r.status).toBe(400);
      await ficha(info, page, "El servidor responde 400", {
        llamadas: [
          llamada(
            `El evaluador envía ${entrada}`,
            "PUT /assessments/organizational/evaluations/…/responses",
            r,
            { indicador: kpi.code, score: nota, observation: observacion }
          ),
        ],
      });
      await entrar(page, evaluador, `/assessments/organizational/${ev.id}`);
      if (observacion === "") {
        const fila = await calificarEnPantalla(page, kpi.name, 7, "");
        await page
          .getByRole("button", { name: "Guardar", exact: true })
          .click();
        await expect(
          fila.getByText("La observación es obligatoria antes de guardar")
        ).toBeVisible();
        await marcarYCapturar(
          info,
          page,
          "La pantalla tampoco deja guardar sin observación",
          fila.getByText("La observación es obligatoria antes de guardar")
        );
      } else {
        await page.getByText(kpi.name, { exact: true }).click();
        const notas = filaKpi(page, kpi.name).getByRole("button", {
          name: /^\d+(\.\d+)?$/,
        });
        await expect(notas).toHaveText(
          Array.from({ length: 10 }, (_, i) => String(i + 1))
        );
        await marcarYCapturar(
          info,
          page,
          "La pantalla solo ofrece notas enteras del 1 al 10",
          notas
        );
      }
      const leida = (await proyecto.leerEvaluacion(
        "organizational",
        ev.id
      )) as any;
      expect(leida.responses).toHaveLength(0);
    });
  }
});

test.describe("HU-22 Calcular los puntajes de sección y global", () => {
  test("CP-22.1 · CP-22.2 Puntajes ponderados de sección y global", async ({
    page,
    tokenSuperadmin,
  }, info) => {
    const { Proyecto } = await import("../apoyo/api");
    const p = await Proyecto.crear(tokenSuperadmin, "puntajes");
    const plantillas = await p.pedir("GET", "/assessments/capacity/templates");
    const plantilla = await p.pedir(
      "GET",
      `/assessments/capacity/templates/${plantillas.body[0].id}`
    );
    const [a, b, ...otras] = (
      plantilla.body.sections as Evaluacion["template"]["sections"]
    ).sort((x, y) => x.number - y.number);
    const pesado = [...a.indicators].sort((x, y) =>
      x.code.localeCompare(y.code, "es", { numeric: true })
    );
    for (const [k, weight] of [1, 1, 2].entries()) {
      await p.pedir(
        "PATCH",
        `/assessments/capacity/indicators/${pesado[k].id}`,
        { weight }
      );
    }
    const perfil = await p.crearPerfil();
    const excluidos = [
      ...pesado.slice(3).map((i) => i.id),
      ...otras.flatMap((s) => s.indicators.map((i) => i.id)),
    ];
    await entrar(page, p.admin);
    await page.getByRole("button", { name: "KPI aplicables" }).click();
    const d = page.getByRole("dialog");
    await d.getByRole("button", { name: /Capacidades/ }).click();
    for (const s of otras) {
      await d
        .getByRole("checkbox", { name: new RegExp(`Área ${s.number}:`) })
        .uncheck();
    }
    const tarjeta = d.locator("div.rounded-2xl").filter({ hasText: "Área 1:" });
    await tarjeta.getByRole("button").last().click();
    for (const i of pesado.slice(3)) {
      await tarjeta
        .locator("label")
        .filter({ has: page.getByText(i.code, { exact: true }) })
        .getByRole("checkbox")
        .uncheck();
    }
    await d.getByRole("button", { name: "Guardar" }).click();
    await expect(d).toBeHidden();

    const ev = await p.crearEvaluacion("capacity", perfil.id);
    const aplicables = ev.template.sections
      .flatMap((s) => s.indicators)
      .filter((i) => i.applicable !== false);
    expect(aplicables).toHaveLength(3 + b.indicators.length);
    expect(aplicables.some((i) => excluidos.includes(i.id))).toBe(false);
    const notas = [4, 6, 8];
    await p.calificarTodo("capacity", ev, (_, posicion, s) =>
      s.number === a.number ? notas[posicion] : 8
    );
    await p.completar("capacity", ev.id);
    const resumen = await p.pedir(
      "GET",
      `/assessments/capacity/evaluations/${ev.id}/summary`
    );
    await adjuntar(info, "resumen del servidor", {
      global: resumen.body.globalScore,
      secciones: resumen.body.sections ?? resumen.body.sectionScores,
    });
    expect(Number(resumen.body.globalScore)).toBeCloseTo(7.25, 2);
    const puntaje = (numero: number) => {
      const s = (resumen.body.sections ?? resumen.body.sectionScores).find(
        (x: any) => x.number === numero
      );
      return Number(s.weightedAvg).toFixed(2);
    };
    expect([puntaje(a.number), puntaje(b.number)]).toEqual(["6.50", "8.00"]);
    await page.goto(`/assessments/capacity/${ev.id}/summary`);
    await expect(
      page.getByRole("row").filter({ hasText: a.name }).first()
    ).toContainText("6.5");
    await expect(
      page.getByRole("row").filter({ hasText: b.name }).first()
    ).toContainText("8.0");
    await expect(page.getByText(/^7\.[23]$/).first()).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "Las dos secciones valen 6.5 y 8.0",
      page.getByRole("row").filter({ hasText: a.name }).first(),
      page.getByRole("row").filter({ hasText: b.name }).first()
    );
    await marcarYCapturar(
      info,
      page,
      "Puntaje global en el resumen",
      page.getByText(/^7\.[23]$/).first()
    );
    await ficha(info, page, "Cálculo de los puntajes", {
      columnas: ["Qué se calcula", "Datos", "Esperado", "Obtenido"],
      filas: [
        ["Sección 1", "notas 4, 6 y 8 con pesos 1, 1 y 2", "6.50", puntaje(1)],
        ["Sección 2", "todas las notas 8", "8.00", puntaje(2)],
        [
          "Global",
          "las dos secciones con igual peso",
          "7.25",
          Number(resumen.body.globalScore).toFixed(2),
        ],
      ],
      nota: "La pantalla muestra los puntajes con un decimal.",
    });
  });
});

test.describe("HU-23 Detectar los indicadores críticos", () => {
  for (const [codigo, nota, manual, critico] of [
    ["CP-23.1.1", 5, false, true],
    ["CP-23.1.2", 6, false, false],
    ["CP-23.1.3", 9, true, true],
  ] as const) {
    test(`${codigo} Nota ${nota}, marcado a mano: ${manual ? "sí" : "no"}`, async ({
      page,
      proyecto,
      evaluador,
      tokenEvaluador,
    }, info) => {
      const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
      const ev = await proyecto.crearEvaluacion("organizational", perfil.id);
      const kpi = primero(ev);
      await entrar(page, evaluador, `/assessments/organizational/${ev.id}`);
      const fila = await calificarEnPantalla(page, kpi.name, nota, "Evidencia");
      const interruptor = fila.getByRole("switch");
      if (manual) await interruptor.click();
      await marcarYCapturar(
        info,
        page,
        `1. Nota ${nota}, marcado a mano: ${manual ? "sí" : "no"}`,
        fila
      );
      expect((await guardar(page)).status()).toBe(200);
      await page.goto(`/assessments/organizational/${ev.id}/summary`);
      await expect(page.getByText("1 / 73")).toBeVisible();
      const tarjeta = page
        .getByRole("button")
        .filter({ hasText: kpi.code })
        .filter({ hasText: kpi.name });
      await expect(tarjeta).toHaveCount(critico ? 1 : 0);
      await marcarYCapturar(
        info,
        page,
        critico
          ? "2. El resumen lo cuenta como crítico"
          : "2. El resumen no tiene KPI críticos",
        kpiCriticos(page)
      );
      if (critico) {
        await marcarYCapturar(
          info,
          page,
          "3. Aparece en la lista de KPI críticos",
          tarjeta
        );
      }
    });
  }
});

test.describe("HU-30 Completar la evaluación y congelar los puntajes", () => {
  test("CP-30.1 No se puede completar con indicadores sin calificar", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    const ev = await proyecto.crearEvaluacion("organizational", perfil.id);
    await proyecto.calificar("organizational", ev.id, [
      { indicador: primero(ev), nota: 7 },
    ]);
    await entrar(
      page,
      evaluador,
      `/assessments/organizational/${ev.id}/summary`
    );
    const completar = page.waitForResponse((r) =>
      r.url().endsWith("/complete")
    );
    await completarEnPantalla(page);
    const r = await completar;
    expect(r.status()).toBe(422);
    const cuerpo = await r.json();
    await adjuntar(info, "respuesta 422", cuerpo);
    expect(
      JSON.stringify(cuerpo).match(/KPI \d+\.\d+/g)?.length ?? 0
    ).toBeGreaterThanOrEqual(1);
    await marcarYCapturar(
      info,
      page,
      "La pantalla avisa que faltan calificaciones y no la completa",
      page.getByText("Faltan calificaciones en algunos KPI").first()
    );
    await ficha(info, page, "El servidor responde 422 con los que faltan", {
      llamadas: [
        {
          quien: "El evaluador intenta completar con 1 de 73 calificados",
          pedido: "POST /assessments/organizational/evaluations/…/complete",
          estado: r.status(),
          recibe: cuerpo,
        },
      ],
    });
    await expect(
      page.getByText("En Progreso", { exact: true }).first()
    ).toBeVisible();
  });

  test("CP-30.2 Completar congela los puntajes", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    const ev = await proyecto.crearEvaluacion("organizational", perfil.id);
    await proyecto.calificarTodo("organizational", ev, (_, i) =>
      i === 0 ? 4 : 8
    );
    await entrar(
      page,
      evaluador,
      `/assessments/organizational/${ev.id}/summary`
    );
    const completar = page.waitForResponse((r) =>
      r.url().endsWith("/complete")
    );
    await completarEnPantalla(page);
    expect((await completar).ok()).toBe(true);
    await expect(
      page.getByText("Completada", { exact: true }).first()
    ).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "Queda completada con su puntaje global y los de cada dimensión",
      page.getByText("Completada", { exact: true }).first()
    );
    const guardada = (await proyecto.leerEvaluacion(
      "organizational",
      ev.id
    )) as any;
    expect(guardada.status).toBe("COMPLETED");
    expect(Number(guardada.globalScore)).toBeGreaterThan(7);
    const r = await proyecto.calificar(
      "organizational",
      ev.id,
      [{ indicador: primero(ev), nota: 10 }],
      tokenEvaluador
    );
    expect(r.status).toBe(409);
    const resumen = await proyecto.pedir(
      "GET",
      `/assessments/organizational/evaluations/${ev.id}/summary`
    );
    expect(resumen.body.globalScore).toEqual(guardada.globalScore);
    await ficha(info, page, "Calificar después de completar responde 409", {
      llamadas: [
        llamada(
          "El evaluador intenta cambiar una nota a 10",
          "PUT /assessments/organizational/evaluations/…/responses",
          r,
          { indicador: primero(ev).code, nota: 10 }
        ),
      ],
      nota: `El puntaje global sigue siendo ${Number(guardada.globalScore).toFixed(2)}.`,
    });
    await page.goto(`/assessments/organizational/${ev.id}`);
    await expect(
      page.getByRole("button", { name: "Guardar", exact: true })
    ).toHaveCount(0);
  });
});

test("CP-31.1 Se devuelve la evaluación abierta", async ({
  page,
  proyecto,
  evaluador,
  tokenEvaluador,
}, info) => {
  const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
  await entrar(page, evaluador);
  const primera = await abrirHerramienta(page, perfil.name, "Organizativa");
  const kpi = primero(await proyecto.leerEvaluacion("organizational", primera));
  await calificarEnPantalla(page, kpi.name, 7, "Calificado la primera vez");
  expect((await guardar(page)).status()).toBe(200);
  await marcarYCapturar(
    info,
    page,
    "1. Evaluación abierta con un KPI calificado",
    filaKpi(page, kpi.name)
  );
  const segunda = await abrirHerramienta(page, perfil.name, "Organizativa");
  expect(segunda).toBe(primera);
  await expect(page.getByText("1 / 73")).toBeVisible();
  await filaKpi(page, kpi.name).getByText(kpi.name, { exact: true }).click();
  await expect(
    filaKpi(page, kpi.name).getByPlaceholder("Justifica la calificación")
  ).toHaveValue("Calificado la primera vez");
  await marcarYCapturar(
    info,
    page,
    "2. Al pedirla otra vez se abre la misma, con lo ya calificado",
    filaKpi(page, kpi.name)
  );
  const r = await proyecto.pedir(
    "POST",
    "/assessments/organizational/evaluations",
    { profileId: perfil.id },
    tokenEvaluador
  );
  expect(r.body.id).toBe(primera);
  await ficha(info, page, "Siempre es la misma evaluación", {
    columnas: ["Pedido", "Identificador de la evaluación"],
    filas: [
      ["Primera vez, desde la pantalla", primera],
      ["Segunda vez, desde la pantalla", segunda],
      ["Tercera vez, directo al servidor", r.body.id],
    ],
  });
});

test.describe("HU-36 Evaluar con la herramienta de capacidades", () => {
  test("CP-36.1 La herramienta tiene su estructura completa", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    await entrar(page, evaluador);
    const id = await abrirHerramienta(page, perfil.name, "Capacidades");
    await expect(page.getByText("0 / 30")).toBeVisible();
    const ev = await proyecto.leerEvaluacion("capacity", id);
    expect(ev.template.sections).toHaveLength(4);
    await marcarYCapturar(
      info,
      page,
      "La evaluación de capacidades tiene 30 KPI",
      page.getByText("0 / 30")
    );
    await ficha(info, page, "30 indicadores en 4 áreas", {
      columnas: ["Área", "Indicadores"],
      filas: [
        ...ev.template.sections.map((s) => [
          `${s.number}. ${s.name}`,
          s.indicators.length,
        ]),
        ["Total", ev.template.sections.flatMap((s) => s.indicators).length],
      ],
    });
  });

  test("CP-36.2 Se aplica la misma regla de cálculo", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    const esperado = (ev: Evaluacion, nota: (i: number) => number) => {
      let suma = 0;
      let pesos = 0;
      for (const s of ev.template.sections) {
        let n = 0;
        let w = 0;
        s.indicators.forEach((i, k) => {
          n += nota(k) * Number(i.weight);
          w += Number(i.weight);
        });
        suma += (n / w) * Number(s.weight);
        pesos += Number(s.weight);
      }
      return suma / pesos;
    };
    const nota = (i: number) => (i % 3) + 6;
    const comparacion: string[][] = [];
    for (const h of ["organizational", "capacity"] as Herramienta[]) {
      const ev = await proyecto.evaluacionCompletada(h, perfil.id, (_, i) =>
        nota(i)
      );
      const fin = (await proyecto.leerEvaluacion(h, ev.id)) as any;
      const calculado = esperado(ev, nota);
      await adjuntar(info, h, {
        esperado: calculado,
        guardado: fin.globalScore,
      });
      expect(Number(fin.globalScore)).toBeCloseTo(calculado, 1);
      comparacion.push([
        h === "capacity" ? "Capacidades" : "Organizativa",
        calculado.toFixed(2),
        Number(fin.globalScore).toFixed(2),
      ]);
      if (h === "capacity") {
        await entrar(page, evaluador, `/assessments/capacity/${ev.id}/summary`);
        await expect(
          page.getByText(calculado.toFixed(1)).first()
        ).toBeVisible();
        await marcarYCapturar(
          info,
          page,
          "Resumen de capacidades con su puntaje global",
          page.getByText(calculado.toFixed(1)).first()
        );
        await ficha(info, page, "Las dos herramientas usan el mismo cálculo", {
          columnas: ["Herramienta", "Calculado en la prueba", "Guardado"],
          filas: comparacion,
          nota: "La prueba aplica a las dos la misma fórmula: media ponderada por peso de indicador y de sección.",
        });
      }
    }
  });
});

test.describe("HU-39 Pedir asistencia de inteligencia artificial", () => {
  test("CP-39.1 La sugerencia no se guarda sola (proveedor simulado)", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    const ev = await proyecto.crearEvaluacion("organizational", perfil.id);
    const kpi = primero(ev);
    await proyecto.calificar("organizational", ev.id, [
      { indicador: kpi, nota: 7 },
    ]);
    let cuerpo: unknown;
    await page.route("**/improve-observation", (ruta) => {
      cuerpo = ruta.request().postDataJSON();
      return ruta.fulfill({
        status: 201,
        json: {
          improved: "Propuesta de redacción más clara",
        },
      });
    });
    await entrar(page, evaluador, `/assessments/organizational/${ev.id}`);
    await page.getByText(kpi.name, { exact: true }).click();
    const fila = filaKpi(page, kpi.name);
    const texto = fila.getByPlaceholder("Justifica la calificación");
    const propuesta = fila.getByRole("region", {
      name: "Redacción propuesta por la IA",
    });
    const guardada = async () =>
      (
        (await proyecto.leerEvaluacion("organizational", ev.id)) as any
      ).responses.find((x: any) => x.indicatorId === kpi.id).observation;
    const original = `Observación del ${kpi.code}`;

    await fila.getByRole("button", { name: "Mejorar redacción" }).click();
    await expect(propuesta).toContainText("Propuesta de redacción más clara");
    expect(cuerpo).toBeTruthy();
    await page.waitForTimeout(6000);
    await expect(texto).toHaveValue(original);
    expect(await guardada()).toBe(original);
    await marcarYCapturar(
      info,
      page,
      "1. La propuesta aparece y la observación no cambia",
      propuesta,
      texto
    );

    await propuesta.getByRole("button", { name: "Descartar" }).click();
    await expect(propuesta).toBeHidden();
    await expect(texto).toHaveValue(original);

    await fila.getByRole("button", { name: "Mejorar redacción" }).click();
    await propuesta
      .getByRole("button", { name: "Usar esta redacción" })
      .click();
    await expect(propuesta).toBeHidden();
    await expect(texto).toHaveValue("Propuesta de redacción más clara");
    await expect.poll(guardada).toBe("Propuesta de redacción más clara");
    await marcarYCapturar(
      info,
      page,
      "2. Solo al aceptarla cambia la observación",
      texto
    );
  });

  test("CP-39.2 El pedido número 11 en un minuto responde 429", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    const ev = await proyecto.crearEvaluacion("organizational", perfil.id);
    const kpi = primero(ev);
    await proyecto.calificar("organizational", ev.id, [
      { indicador: kpi, nota: 7 },
    ]);
    const estados: number[] = [];
    for (let i = 0; i < 11; i += 1) {
      const r = await pedir(
        "POST",
        `/${proyecto.id}/assessments/organizational/evaluations/${ev.id}/responses/${kpi.id}/improve-observation`,
        { token: tokenEvaluador, cuerpo: { observation: "texto", score: 7 } }
      );
      estados.push(r.status);
    }
    await adjuntar(info, "estados", estados);
    expect(estados.slice(0, 10)).not.toContain(429);
    expect(estados[10]).toBe(429);
    await ficha(info, page, "El pedido número 11 responde 429", {
      columnas: ["Pedido", "Respuesta del servidor"],
      filas: estados.map((e, i) => [
        i + 1,
        e === 429
          ? "429, límite alcanzado"
          : `${e}, aceptado (en esta copia el proveedor no está configurado)`,
      ]),
    });
    await entrar(page, evaluador, `/assessments/organizational/${ev.id}`);
    await page.getByText(kpi.name, { exact: true }).click();
    const desdePantalla = page.waitForResponse((x) =>
      x.url().includes("improve-observation")
    );
    await filaKpi(page, kpi.name)
      .getByRole("button", { name: "Mejorar redacción" })
      .click();
    expect((await desdePantalla).status()).toBe(429);
    await expect(
      page.getByText("Error", { exact: true }).first()
    ).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "Desde la pantalla se avisa que se alcanzó el límite",
      page.getByText(/Demasiados intentos/).first()
    );
  });

  test("CP-39.3 Si el servicio falla la plataforma sigue funcionando", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    const ev = await proyecto.crearEvaluacion("organizational", perfil.id);
    const [kpi, otro] = ev.template.sections[0].indicators;
    await proyecto.calificar("organizational", ev.id, [
      { indicador: kpi, nota: 7 },
    ]);
    await entrar(page, evaluador, `/assessments/organizational/${ev.id}`);
    await page.getByText(kpi.name, { exact: true }).click();
    const r = page.waitForResponse((x) =>
      x.url().includes("improve-observation")
    );
    await filaKpi(page, kpi.name)
      .getByRole("button", { name: "Mejorar redacción" })
      .click();
    expect((await r).status()).toBeGreaterThanOrEqual(500);
    await expect(
      page.getByText("Error", { exact: true }).first()
    ).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "1. Aviso de que la asistencia no está disponible",
      page.getByText(/La asistencia con IA no está disponible/).first()
    );
    await calificarEnPantalla(page, otro.name, 8, "Sigue funcionando");
    expect((await guardar(page)).status()).toBe(200);
    await expect(page.getByText("2 / 73")).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "2. Se puede seguir calificando",
      filaKpi(page, otro.name),
      page.getByText("2 / 73")
    );
  });
});

test("CP-41.1 Los cambios de otro evaluador aparecen sin recargar", async ({
  page,
  browser,
  proyecto,
  evaluador,
  tokenEvaluador,
}, info) => {
  const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
  const ev = await proyecto.crearEvaluacion("organizational", perfil.id);
  const kpi = primero(ev);
  const contexto = await browser.newContext({
    baseURL: "http://localhost:5273",
  });
  const segunda = await contexto.newPage();
  await entrar(segunda, proyecto.admin, `/assessments/organizational/${ev.id}`);
  await expect(segunda.getByText("0 / 73")).toBeVisible();
  await marcarYCapturar(
    info,
    segunda,
    "1. Segunda persona, antes: 0 de 73",
    segunda.getByText("0 / 73")
  );
  await segunda.waitForTimeout(1500);
  await entrar(page, evaluador, `/assessments/organizational/${ev.id}`);
  await calificarEnPantalla(page, kpi.name, 9, "Visto en tiempo real");
  expect((await guardar(page)).status()).toBe(200);
  await marcarYCapturar(
    info,
    page,
    "2. La primera persona guarda un 9",
    filaKpi(page, kpi.name)
  );
  await expect(segunda.getByText("1 / 73")).toBeVisible();
  await segunda.getByText(kpi.name, { exact: true }).click();
  await expect(
    filaKpi(segunda, kpi.name).getByPlaceholder("Justifica la calificación")
  ).toHaveValue("Visto en tiempo real");
  await marcarYCapturar(
    info,
    segunda,
    "3. La segunda persona lo ve sin recargar",
    filaKpi(segunda, kpi.name),
    segunda.getByText("1 / 73")
  );
});

test.describe("HU-42 Guardar calificaciones sin conexión", () => {
  test("CP-42.1 · CP-42.2 Sin red queda en cola y al volver la red se envía", async ({
    page,
    context,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    const ev = await proyecto.crearEvaluacion("organizational", perfil.id);
    const kpi = primero(ev);
    await entrar(page, evaluador, `/assessments/organizational/${ev.id}`);
    await expect(page.getByText("0 / 73")).toBeVisible();
    await context.setOffline(true);
    await calificarEnPantalla(page, kpi.name, 8, "Anotado sin señal");
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page.getByText("Guardado sin conexión").first()).toBeVisible();
    await expect(page.getByText(/Pendiente de sincronizar/)).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "1. La persona califica con 8 sin conexión",
      filaKpi(page, kpi.name)
    );
    await marcarYCapturar(
      info,
      page,
      "2. Queda guardado en el navegador y pendiente de enviar",
      page.getByText(/Pendiente de sincronizar/),
      filaKpi(page, kpi.name)
    );
    const sinEnviar = (await proyecto.leerEvaluacion(
      "organizational",
      ev.id
    )) as any;
    expect(sinEnviar.responses).toHaveLength(0);
    await context.setOffline(false);
    await expect(page.getByText(/Pendiente de sincronizar/)).toBeHidden({
      timeout: 40_000,
    });
    const enviada = (await proyecto.leerEvaluacion(
      "organizational",
      ev.id
    )) as any;
    expect(enviada.responses[0].score).toBe(8);
    expect(enviada.responses[0].observation).toBe("Anotado sin señal");
    await page.reload();
    await expect(page.getByText("1 / 73")).toBeVisible();
    await filaKpi(page, kpi.name).getByText(kpi.name, { exact: true }).click();
    await expect(page.getByText(/Pendiente de sincronizar/)).toHaveCount(0);
    await marcarYCapturar(
      info,
      page,
      "3. Al volver la red se envía y ya no queda nada pendiente",
      filaKpi(page, kpi.name),
      page.getByText("1 / 73")
    );
    await ficha(info, page, "Lo que tenía el servidor en cada momento", {
      columnas: ["Momento", "Calificaciones en el servidor"],
      filas: [
        ["Sin conexión", sinEnviar.responses.length],
        [
          "Con la conexión de vuelta",
          `${enviada.responses.length}: nota ${enviada.responses[0].score}, «${enviada.responses[0].observation}»`,
        ],
      ],
    });
  });

  test("CP-42.3 Un rechazo del servidor no se encola", async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    const ev = await proyecto.crearEvaluacion("organizational", perfil.id);
    const kpi = primero(ev);
    await entrar(page, evaluador, `/assessments/organizational/${ev.id}`);
    await page.route("**/responses", async (ruta) => {
      const datos = ruta.request().postDataJSON();
      for (const r of datos.responses) r.score = 11;
      await ruta.continue({ postData: JSON.stringify(datos) });
    });
    await calificarEnPantalla(page, kpi.name, 8, "Dato alterado");
    const rechazo = await guardar(page);
    expect(rechazo.status()).toBe(400);
    const respuesta = await rechazo.json();
    await expect(
      page.getByText("Error", { exact: true }).first()
    ).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      "Se muestra el error y no aparece el aviso de pendiente",
      page.getByText("Error", { exact: true }).first()
    );
    await ficha(info, page, "El servidor rechaza la nota con 400", {
      llamadas: [
        {
          quien: "La prueba altera la nota a 11 en el camino",
          pedido: "PUT /assessments/organizational/evaluations/…/responses",
          envia: { indicador: kpi.code, score: 11 },
          estado: rechazo.status(),
          recibe: respuesta,
        },
      ],
    });
    await expect(page.getByText(/Pendiente de sincronizar/)).toHaveCount(0);
    await expect(page.getByText("Guardado sin conexión")).toHaveCount(0);
  });
});
