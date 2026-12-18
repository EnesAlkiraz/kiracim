const revisions = new Map<string, number>();

export function getInsightsRevision(accountId: string): number {
  return revisions.get(accountId) ?? 0;
}

export function bumpInsightsRevision(accountId: string): void {
  revisions.set(accountId, getInsightsRevision(accountId) + 1);
}