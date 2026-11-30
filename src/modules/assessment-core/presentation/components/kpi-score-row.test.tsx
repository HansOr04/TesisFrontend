import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useState } from "react";
import { I18nProvider } from "@/shared/i18n/i18n";
import { KpiScoreRow } from "./kpi-score-row";

const t = (key: string) => key;

describe("KpiScoreRow (FE3-B03)", () => {
  it("starts collapsed and expands on click", () => {
    render(
      <KpiScoreRow
        indicatorId="i1"
        number={1}
        code="KPI 1.1"
        name="KPI 1"
        score={null}
        observation=""
        manualCritical={false}
        t={t}
        onChange={vi.fn()}
      />
    );

    expect(screen.queryByText("1")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("KPI 1"));
    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it("calls onChange with the selected score, keeping the current observation", () => {
    const onChange = vi.fn();
    render(
      <KpiScoreRow
        indicatorId="i1"
        number={1}
        code="KPI 1.1"
        name="KPI 1"
        score={null}
        observation="obs previa"
        manualCritical={false}
        t={t}
        onChange={onChange}
      />
    );

    fireEvent.click(screen.getByText("KPI 1"));
    fireEvent.click(screen.getByText("8"));

    expect(onChange).toHaveBeenCalledWith("i1", 8, "obs previa", false);
  });

  it("shows the observation warning only when a score is selected but no observation is set", () => {
    render(
      <KpiScoreRow
        indicatorId="i1"
        number={1}
        code="KPI 1.1"
        name="KPI 1"
        score={4}
        observation=""
        manualCritical={false}
        t={t}
        onChange={vi.fn()}
      />
    );

    fireEvent.click(screen.getByText("KPI 1"));
    expect(
      screen.getByText("app.assessment.organizational.observationRequired")
    ).toBeInTheDocument();
  });

  it("does not show the warning once an observation is present", () => {
    render(
      <KpiScoreRow
        indicatorId="i1"
        number={1}
        code="KPI 1.1"
        name="KPI 1"
        score={4}
        observation="Justificación concreta"
        manualCritical={false}
        t={t}
        onChange={vi.fn()}
      />
    );

    fireEvent.click(screen.getByText("KPI 1"));
    expect(
      screen.queryByText("app.assessment.organizational.observationRequired")
    ).not.toBeInTheDocument();
  });

  it("shows a colored score badge on the collapsed header once answered", () => {
    const { container } = render(
      <KpiScoreRow
        indicatorId="i1"
        number={1}
        code="KPI 1.1"
        name="KPI 1"
        score={9}
        observation="obs"
        manualCritical={false}
        t={t}
        onChange={vi.fn()}
      />
    );

    expect(container.querySelector(".rounded-full")?.textContent).toBe("9");
  });

  it("in read-only mode shows what was recorded and ignores clicks", () => {
    const onChange = vi.fn();
    render(
      <KpiScoreRow
        indicatorId="i1"
        number={1}
        code="KPI 1.1"
        name="KPI 1"
        score={6}
        observation="Registrada en el primer taller"
        manualCritical={false}
        t={t}
        onChange={onChange}
        onImproveObservation={vi.fn()}
        readOnly
      />
    );

    fireEvent.click(screen.getByText("KPI 1"));
    fireEvent.click(screen.getByRole("button", { name: "8" }));

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "8" })).toBeDisabled();
    expect(
      screen.getByDisplayValue("Registrada en el primer taller")
    ).toHaveAttribute("readonly");
    expect(screen.getByRole("switch")).toBeDisabled();
    expect(
      screen.queryByText("app.assessment.organizational.improveObservation")
    ).not.toBeInTheDocument();
  });

  describe("al cambiar una nota ya puesta", () => {
    function Harness({ onChange }: { onChange: (...args: unknown[]) => void }) {
      const [value, setValue] = useState({
        score: 5 as number | null,
        observation: "Faltan las actas de asamblea.",
      });
      return (
        <I18nProvider>
          <KpiScoreRow
            indicatorId="i1"
            number={1}
            code="KPI 1.1"
            name="KPI 1"
            score={value.score}
            observation={value.observation}
            manualCritical={false}
            t={t}
            onChange={(id, score, observation, critical) => {
              onChange(id, score, observation, critical);
              setValue({ score, observation });
            }}
          />
          <output data-testid="observation">{value.observation}</output>
        </I18nProvider>
      );
    }

    it("vacía la observación y deja recuperarla", () => {
      const onChange = vi.fn();
      render(<Harness onChange={onChange} />);
      fireEvent.click(screen.getByText("KPI 1"));

      fireEvent.click(screen.getByText("9"));
      expect(onChange).toHaveBeenLastCalledWith("i1", 9, "", false);
      expect(screen.getByText(/de 5 a 9/)).toBeInTheDocument();

      fireEvent.click(screen.getByText("Recuperar la observación anterior"));
      expect(onChange).toHaveBeenLastCalledWith(
        "i1",
        9,
        "Faltan las actas de asamblea.",
        false
      );
      expect(screen.getByTestId("observation")).toHaveTextContent(
        "Faltan las actas de asamblea."
      );
      expect(screen.queryByText(/de 5 a 9/)).not.toBeInTheDocument();
    });

    it("recuerda la nota y el texto originales tras varios cambios", () => {
      render(<Harness onChange={vi.fn()} />);
      fireEvent.click(screen.getByText("KPI 1"));
      fireEvent.click(screen.getByText("9"));
      fireEvent.click(screen.getByText("7"));
      expect(screen.getByText(/de 5 a 7/)).toBeInTheDocument();
      fireEvent.click(screen.getByText("Recuperar la observación anterior"));
      expect(screen.getByTestId("observation")).toHaveTextContent(
        "Faltan las actas de asamblea."
      );
    });

    it("no muestra el aviso al escribir una observación nueva", () => {
      render(<Harness onChange={vi.fn()} />);
      fireEvent.click(screen.getByText("KPI 1"));
      fireEvent.click(screen.getByText("9"));
      fireEvent.change(screen.getByRole("textbox"), {
        target: { value: "Ya presentaron las actas." },
      });
      expect(screen.queryByText(/de 5 a 9/)).not.toBeInTheDocument();
    });
  });
});
