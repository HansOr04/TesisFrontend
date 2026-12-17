import {
  adjuntar,
  calificarEnPantalla,
  expect,
  marcarYCapturar,
  test,
} from "../apoyo/base";

for (const [equipo, width, height] of [
  ["teléfono", 375, 812],
  ["tableta", 768, 1024],
] as const) {
  test(`CP-58.1 (${equipo}) Registro, calificación y plan de acción sin desplazamiento horizontal`, async ({
    page,
    proyecto,
    evaluador,
    tokenEvaluador,
  }, info) => {
    await page.setViewportSize({ width, height });
    const perfil = await proyecto.crearPerfil({}, tokenEvaluador);
    const ev = await proyecto.crearEvaluacion("organizational", perfil.id);
    const kpi = ev.template.sections[0].indicators[0];
    await page.goto("/login");
    await page.getByLabel("Correo").fill(evaluador.email);
    await page.getByLabel("Contraseña").fill(evaluador.clave);
    await page.getByRole("button", { name: "Ingresar" }).click();
    await expect(page).toHaveURL(/\/assessments/);
    const anchos: Record<string, number> = {};
    const medir = async (pantalla: string) => {
      await page.waitForLoadState("networkidle");
      anchos[pantalla] = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth
      );
      await marcarYCapturar(info, page, `${pantalla} (${equipo})`);
    };
    await expect(page.getByText(perfil.name).first()).toBeVisible();
    await medir("organizaciones");
    await page.goto("/assessments/new");
    await page.getByRole("button", { name: "Siguiente" }).click();
    await medir("registro");
    await page.goto(`/assessments/organizational/${ev.id}`);
    await calificarEnPantalla(page, kpi.name, 4, "Desde el equipo móvil");
    await medir("calificación");
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page.getByText("1 / 73")).toBeVisible();
    const medida = await proyecto.pedir(
      "POST",
      `/assessments/organizational/evaluations/${ev.id}/measures`,
      {
        indicatorId: kpi.id,
        name: "Capacitar al personal",
        responsible: "Gerencia",
        startDate: "2026-12-01",
        endDate: "2027-02-15",
      },
      tokenEvaluador
    );
    expect(medida.status).toBe(201);
    await page.goto(`/assessments/organizational/${ev.id}/action-plan`);
    await expect(page.getByText("Capacitar al personal").first()).toBeVisible();
    await medir("plan de acción");
    await adjuntar(info, "píxeles que desbordan", anchos);
    expect(anchos).toEqual({
      organizaciones: 0,
      registro: 0,
      calificación: 0,
      "plan de acción": 0,
    });
  });
}
