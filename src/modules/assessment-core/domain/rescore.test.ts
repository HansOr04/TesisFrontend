import { describe, expect, it } from "vitest";
import { observationAfterRescore } from "./rescore";

describe("observationAfterRescore", () => {
  it("vacía la observación cuando cambia una nota ya puesta", () => {
    expect(observationAfterRescore(5, 9, "Faltan las actas")).toBe("");
  });

  it("la conserva en la primera nota del KPI", () => {
    expect(observationAfterRescore(null, 9, "Escrita antes")).toBe(
      "Escrita antes"
    );
  });

  it("la conserva si se pulsa la misma nota", () => {
    expect(observationAfterRescore(5, 5, "Faltan las actas")).toBe(
      "Faltan las actas"
    );
  });
});
