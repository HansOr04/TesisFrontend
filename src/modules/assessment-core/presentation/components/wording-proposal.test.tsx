import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/shared/i18n/i18n";
import { KpiScoreRowRisk } from "@/modules/risk-tool/presentation/components/kpi-score-row-risk";
import { KpiScoreRow } from "./kpi-score-row";

const common = {
  indicatorId: "i1",
  number: 1,
  name: "KPI 1",
  score: 7,
  observation: "texto original",
  manualCritical: false,
  t: (key: string) => key,
};

const tools = {
  organizativa: {
    row: (props: Record<string, unknown>) => (
      <KpiScoreRow {...common} code="KPI 1.1" onChange={vi.fn()} {...props} />
    ),
    accepted: ["i1", 7, "texto claro", false],
  },
  riesgos: {
    row: (props: Record<string, unknown>) => (
      <KpiScoreRowRisk
        {...common}
        riskDescription="riesgo"
        riskType="tipo"
        onChange={vi.fn()}
        {...props}
      />
    ),
    accepted: ["i1", 7, "texto claro", "riesgo", "tipo", false],
  },
};

describe.each(Object.entries(tools))(
  "propuesta de redacción en %s",
  (_, { row, accepted }) => {
    const open = async (onChange: () => void) => {
      const improve = vi.fn().mockResolvedValue("texto claro");
      const view = render(
        <I18nProvider>
          {row({ onChange, onImproveObservation: improve })}
        </I18nProvider>
      );
      fireEvent.click(screen.getByText("KPI 1"));
      fireEvent.click(
        screen.getByRole("button", { name: /Mejorar redacción/ })
      );
      await screen.findByText("texto claro");
      return { ...view, improve };
    };

    it("no cambia la observación hasta aceptarla", async () => {
      const onChange = vi.fn();
      await open(onChange);
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByDisplayValue("texto original")).toBeInTheDocument();

      fireEvent.click(
        screen.getByRole("button", { name: /Usar esta redacción/ })
      );
      expect(onChange).toHaveBeenCalledExactlyOnceWith(...accepted);
      expect(screen.queryByText("texto claro")).not.toBeInTheDocument();
    });

    it("se puede descartar", async () => {
      const onChange = vi.fn();
      await open(onChange);
      fireEvent.click(screen.getByRole("button", { name: /Descartar/ }));
      expect(screen.queryByText("texto claro")).not.toBeInTheDocument();
      expect(onChange).not.toHaveBeenCalled();
    });

    it("desaparece si cambia la nota", async () => {
      const { rerender, improve } = await open(vi.fn());
      rerender(
        <I18nProvider>
          {row({ score: 3, onImproveObservation: improve })}
        </I18nProvider>
      );
      expect(screen.queryByText("texto claro")).not.toBeInTheDocument();
    });

    it("si la IA falla no muestra propuesta", async () => {
      const improve = vi.fn().mockResolvedValue(null);
      render(
        <I18nProvider>{row({ onImproveObservation: improve })}</I18nProvider>
      );
      fireEvent.click(screen.getByText("KPI 1"));
      fireEvent.click(
        screen.getByRole("button", { name: /Mejorar redacción/ })
      );
      await waitFor(() => expect(improve).toHaveBeenCalled());
      expect(screen.queryByRole("region")).not.toBeInTheDocument();
    });
  }
);
