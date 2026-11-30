import { useState } from "react";
import { Textarea } from "@/shared/ui/textarea";
import { Input } from "@/shared/ui/input";
import { Button } from "@/shared/ui/button";
import { Switch } from "@/shared/ui/switch";
import { cn } from "@/shared/lib/utils";
import { AlertTriangle, Sparkles, Loader2 } from "lucide-react";
import { gaugeColor } from "@/modules/assessment-core/presentation/components/gauge";
import { KpiHelpRubricButtons } from "@/modules/assessment-core/presentation/components/kpi-help-rubric-buttons";
import {
  RescoreNotice,
  useRescore,
} from "@/modules/assessment-core/presentation/components/rescore-notice";

interface KpiScoreRowRiskProps {
  indicatorId: string;
  number: number;
  name: string;
  description?: string;
  helpText?: string;
  scoringRubric?: string;
  score: number | null;
  observation: string;
  riskDescription: string;
  riskType: string;
  manualCritical: boolean;
  t: (key: string) => string;
  onChange: (
    indicatorId: string,
    score: number | null,
    observation: string,
    riskDescription: string,
    riskType: string,
    manualCritical: boolean
  ) => void;
  onImproveObservation?: () => void;
  improvingObservation?: boolean;
  readOnly?: boolean;
}

const SCORE_BUTTONS = Array.from({ length: 10 }, (_, i) => i + 1);

export function KpiScoreRowRisk({
  indicatorId,
  number,
  name,
  description,
  helpText,
  scoringRubric,
  score,
  observation,
  riskDescription,
  riskType,
  manualCritical,
  t,
  onChange,
  onImproveObservation,
  improvingObservation,
  readOnly = false,
}: KpiScoreRowRiskProps) {
  const [expanded, setExpanded] = useState(false);
  const { cleared, rescore, forget } = useRescore(score, observation);
  const isAnswered = score !== null;
  const showObservationWarning =
    !readOnly && score !== null && observation.trim().length === 0;
  const showRiskWarning =
    !readOnly && score !== null && riskDescription.trim().length === 0;
  const isAutoCritical = score !== null && score <= 5;

  return (
    <div
      className={cn(
        "rounded-2xl border bg-card transition-all",
        expanded
          ? "border-brand/40 shadow-card"
          : "border-border/70 hover:border-brand/30 hover:shadow-card"
      )}
    >
      <div
        role="button"
        tabIndex={0}
        className="w-full flex items-start gap-3 p-4 text-left cursor-pointer"
        onClick={() => {
          setExpanded((prev) => !prev);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setExpanded((prev) => !prev);
          }
        }}
      >
        <span className="shrink-0 mt-0.5 rounded-lg bg-brand/8 px-2 py-1 text-xs font-bold text-brand-deep tabular-nums">
          {String(number).padStart(2, "0")}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <p className="text-base font-semibold leading-snug">{name}</p>
            <KpiHelpRubricButtons
              helpText={helpText}
              scoringRubric={scoringRubric}
              t={t}
            />
          </div>
          {description && (
            <p className="text-sm text-muted-foreground mt-1 leading-relaxed line-clamp-2">
              {description}
            </p>
          )}
        </div>
        {manualCritical && !isAutoCritical && (
          <span
            className="shrink-0 flex items-center gap-1 rounded-full bg-danger/10 px-2 py-1 text-xs font-bold text-danger"
            title={t("app.assessment.organizational.manualCritical")}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
          </span>
        )}
        {isAnswered && (
          <span
            className="shrink-0 rounded-full h-7 w-7 flex items-center justify-center text-sm font-bold text-white"
            style={{ backgroundColor: gaugeColor(score) }}
          >
            {score}
          </span>
        )}
      </div>

      {expanded && (
        <div className="px-4 pb-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            {SCORE_BUTTONS.map((n) => {
              const isLow = n <= 5;
              const selected = score === n;
              return (
                <button
                  key={n}
                  type="button"
                  disabled={readOnly}
                  onClick={() => {
                    onChange(
                      indicatorId,
                      n,
                      rescore(n),
                      riskDescription,
                      riskType,
                      manualCritical
                    );
                  }}
                  className={cn(
                    "h-10 w-10 rounded-md text-base font-semibold border transition-all",
                    isLow
                      ? "border-danger/30 text-danger bg-danger/5"
                      : "border-success/30 text-success bg-success/5",
                    selected &&
                      (isLow
                        ? "border-danger/30 ring-2 ring-red-300"
                        : "border-success/30 ring-2 ring-green-300"),
                    readOnly && "cursor-default",
                    readOnly && !selected && "opacity-40"
                  )}
                >
                  {n}
                </button>
              );
            })}
          </div>
          {!readOnly && cleared && (
            <RescoreNotice
              cleared={cleared}
              onRestore={(previous) => {
                forget();
                onChange(
                  indicatorId,
                  score,
                  previous,
                  riskDescription,
                  riskType,
                  manualCritical
                );
              }}
            />
          )}
          <Textarea
            value={observation}
            readOnly={readOnly}
            onChange={(e) => {
              onChange(
                indicatorId,
                score,
                e.target.value,
                riskDescription,
                riskType,
                manualCritical
              );
            }}
            placeholder={t(
              "app.assessment.organizational.observationPlaceholder"
            )}
            className="text-base min-h-[80px] border-warning/40 focus-visible:ring-brand"
            rows={3}
          />
          <label className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/30 px-3 py-2">
            <span className="flex items-center gap-2 text-sm">
              <AlertTriangle
                className={cn(
                  "h-4 w-4",
                  manualCritical ? "text-danger" : "text-muted-foreground"
                )}
              />
              {t("app.assessment.organizational.manualCritical")}
            </span>
            <Switch
              checked={manualCritical}
              disabled={readOnly}
              onCheckedChange={(next) => {
                onChange(
                  indicatorId,
                  score,
                  observation,
                  riskDescription,
                  riskType,
                  next
                );
              }}
              aria-label={t("app.assessment.organizational.manualCritical")}
            />
          </label>
          {!readOnly &&
            onImproveObservation &&
            score !== null &&
            observation.trim().length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 px-2 text-sm text-muted-foreground"
                disabled={improvingObservation}
                onClick={(e) => {
                  e.stopPropagation();
                  onImproveObservation();
                }}
              >
                {improvingObservation ? (
                  <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4 mr-1" />
                )}
                {improvingObservation
                  ? t("app.assessment.organizational.improvingObservation")
                  : t("app.assessment.organizational.improveObservation")}
              </Button>
            )}
          {showObservationWarning && (
            <p
              className="flex items-center gap-1 text-sm"
              style={{ color: "var(--color-warning)" }}
            >
              <AlertTriangle className="h-4 w-4" />
              {t("app.assessment.organizational.observationRequired")}
            </p>
          )}

          <div className="pt-3 border-t space-y-2">
            <p className="text-sm font-semibold text-muted-foreground">
              {t("app.assessment.risk.riskSectionTitle")}
            </p>
            <Textarea
              value={riskDescription}
              readOnly={readOnly}
              onChange={(e) => {
                onChange(
                  indicatorId,
                  score,
                  observation,
                  e.target.value,
                  riskType,
                  manualCritical
                );
              }}
              placeholder={t("app.assessment.risk.riskDescriptionPlaceholder")}
              className="text-base min-h-[64px] border-danger/30 focus-visible:ring-red-300"
              rows={2}
            />
            <Input
              value={riskType}
              readOnly={readOnly}
              onChange={(e) => {
                onChange(
                  indicatorId,
                  score,
                  observation,
                  riskDescription,
                  e.target.value,
                  manualCritical
                );
              }}
              placeholder={t("app.assessment.risk.riskTypePlaceholder")}
              className="text-base h-9"
            />
            {showRiskWarning && (
              <p
                className="flex items-center gap-1 text-sm"
                style={{ color: "var(--color-warning)" }}
              >
                <AlertTriangle className="h-4 w-4" />
                {t("app.assessment.risk.riskDescriptionRequired")}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
