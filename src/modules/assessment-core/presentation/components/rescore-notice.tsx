import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { useTranslation } from "@/shared/i18n/i18n";
import { observationAfterRescore } from "@/modules/assessment-core/domain/rescore";

interface Cleared {
  from: number;
  to: number;
  observation: string;
}

export function useRescore(score: number | null, observation: string) {
  const [cleared, setCleared] = useState<Cleared | null>(null);

  const rescore = (next: number): string => {
    const kept = observationAfterRescore(score, next, observation);
    if (score !== null && kept !== observation && observation.trim()) {
      setCleared({
        from: cleared?.from ?? score,
        to: next,
        observation: cleared?.observation ?? observation,
      });
    } else if (cleared && next !== score) {
      setCleared({ ...cleared, to: next });
    }
    return kept;
  };

  return {
    cleared: cleared && !observation.trim() ? cleared : null,
    rescore,
    forget: () => setCleared(null),
  };
}

export function RescoreNotice({
  cleared,
  onRestore,
}: {
  cleared: Cleared;
  onRestore: (observation: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
      <span>
        {t("app.assessment.rescore.cleared", {
          from: cleared.from,
          to: cleared.to,
        })}
      </span>
      <button
        type="button"
        className="inline-flex items-center gap-1 font-semibold text-brand-deep hover:underline"
        onClick={() => onRestore(cleared.observation)}
      >
        <RotateCcw className="h-3.5 w-3.5" />
        {t("app.assessment.rescore.restore")}
      </button>
    </div>
  );
}
