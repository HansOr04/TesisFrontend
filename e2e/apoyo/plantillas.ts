import type { Locator, Page as Pagina } from "@playwright/test";
import { campo, expect } from "./base";

export async function abrirSeccion(page: Pagina, titulo: string) {
  const tarjeta = page
    .locator("div")
    .filter({ has: page.getByText(titulo, { exact: false }) })
    .filter({ has: page.getByRole("button", { name: "Editar" }) })
    .last();
  await tarjeta.getByRole("button").first().click();
  return tarjeta;
}

export async function editarPrimerKpi(
  page: Pagina,
  peso: string,
  antesDeGuardar?: (ventana: Locator) => Promise<void>
) {
  await abrirSeccion(page, "Área 1:");
  const boton = page.getByTitle("Desactivar KPI").first();
  await expect(boton).toBeVisible();
  await boton
    .locator("xpath=preceding-sibling::button[@aria-label='Editar']")
    .click();
  const d = page.getByRole("dialog");
  await campo(d, "Peso").fill(peso);
  await antesDeGuardar?.(d);
  await d.getByRole("button", { name: "Guardar" }).click();
  return d;
}
