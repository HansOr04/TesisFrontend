import {
  adjuntar,
  entrar,
  expect,
  ficha,
  marcarYCapturar,
  test,
} from "../apoyo/base";

for (const [codigo, herramienta, ruta, indicadores, secciones] of [
  ["CP-01.1", "Herramienta Organizativa", "organizational", 73, 6],
  ["CP-02.1", "Herramienta de Capacidades", "capacity", 30, 4],
  ["CP-02.2", "Herramienta de Riesgos", "risk", 46, 4],
] as const) {
  test(`${codigo} ${herramienta}: ${indicadores} indicadores en ${secciones} secciones`, async ({
    page,
    proyecto,
  }, info) => {
    const perfil = await proyecto.crearPerfil();
    const ev = await proyecto.crearEvaluacion(ruta, perfil.id);
    await entrar(page, proyecto.admin, `/assessments/${ruta}/${ev.id}`);
    await expect(page.getByText(`0 / ${indicadores}`)).toBeVisible();
    expect(ev.template.sections).toHaveLength(secciones);
    const todos = ev.template.sections.flatMap((s) => s.indicators);
    expect(todos).toHaveLength(indicadores);
    for (const i of todos) {
      expect(i.code).toBeTruthy();
      expect(i.name).toBeTruthy();
      expect(Number(i.weight)).toBeGreaterThan(0);
    }
    await marcarYCapturar(
      info,
      page,
      `La evaluación tiene ${indicadores} KPI`,
      page.getByText(`0 / ${indicadores}`)
    );
    await page.goto(`/assessments/${ruta}/admin`);
    await expect(
      page.getByText(ev.template.sections.at(-1)!.name).first()
    ).toBeVisible();
    await marcarYCapturar(
      info,
      page,
      `Estructura con sus ${secciones} secciones`
    );
    await ficha(
      info,
      page,
      `${indicadores} indicadores en ${secciones} secciones`,
      {
        columnas: ["Sección", "Indicadores", "Del", "Al"],
        filas: [
          ...ev.template.sections.map((s) => [
            `${s.number}. ${s.name}`,
            s.indicators.length,
            s.indicators[0].code,
            s.indicators.at(-1)!.code,
          ]),
          ["Total", todos.length, "", ""],
        ],
        nota: `Los ${todos.length} indicadores tienen código, nombre, peso mayor que 0 y sección.`,
      }
    );
    await adjuntar(
      info,
      "catálogo",
      ev.template.sections.map((s) => ({
        seccion: s.name,
        indicadores: s.indicators.length,
      }))
    );
  });
}
