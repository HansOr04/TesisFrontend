import type { AssessmentEvaluationStatus } from "@/modules/assessment-core/infrastructure/assessment-api";

const STATUS_KEYS: Record<AssessmentEvaluationStatus, string> = {
  DRAFT: "app.assessment.organizational.statusDraft",
  IN_PROGRESS: "app.assessment.organizational.statusInProgress",
  COMPLETED: "app.assessment.organizational.statusCompleted",
  ARCHIVED: "app.assessment.organizational.statusArchived",
};

export function evaluationStatusKey(
  status: AssessmentEvaluationStatus
): string {
  return STATUS_KEYS[status];
}
