import { useState } from "react";
import { Check, Loader2, Sparkles, X } from "lucide-react";
import { useTranslation } from "@/shared/i18n/i18n";
import { Button } from "@/shared/ui/button";

export function useWordingProposal(
  improve?: () => Promise<string | null>,
  score?: number | null
) {
  const [proposal, setProposal] = useState<{
    text: string;
    score: number | null | undefined;
  } | null>(null);

  return {
    proposal: proposal && proposal.score === score ? proposal.text : null,
    request: async () => {
      setProposal(null);
      const text = await improve?.();
      if (text) setProposal({ text, score });
    },
    discard: () => setProposal(null),
  };
}

export function ImproveWording({
  proposal,
  improving,
  onRequest,
  onAccept,
  onDiscard,
}: {
  proposal: string | null;
  improving?: boolean;
  onRequest: () => void;
  onAccept: (text: string) => void;
  onDiscard: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-8 px-2 text-sm text-muted-foreground"
        disabled={improving}
        onClick={onRequest}
      >
        {improving ? (
          <Loader2 className="h-4 w-4 mr-1 animate-spin" />
        ) : (
          <Sparkles className="h-4 w-4 mr-1" />
        )}
        {improving
          ? t("app.assessment.organizational.improvingObservation")
          : t("app.assessment.organizational.improveObservation")}
      </Button>
      {proposal && (
        <div
          role="region"
          aria-label={t("app.assessment.wordingProposal.title")}
          className="space-y-2 rounded-xl border border-brand/40 bg-brand/5 px-3 py-2"
        >
          <p className="text-xs font-semibold text-brand-deep">
            {t("app.assessment.wordingProposal.title")}
          </p>
          <p className="whitespace-pre-wrap text-sm">{proposal}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={() => onAccept(proposal)}>
              <Check className="h-4 w-4 mr-1" />
              {t("app.assessment.wordingProposal.accept")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onDiscard}
            >
              <X className="h-4 w-4 mr-1" />
              {t("app.assessment.wordingProposal.discard")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
