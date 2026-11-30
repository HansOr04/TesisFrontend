export function observationAfterRescore(
  previousScore: number | null,
  nextScore: number,
  observation: string
): string {
  const rescored = previousScore !== null && previousScore !== nextScore;
  return rescored ? "" : observation;
}
