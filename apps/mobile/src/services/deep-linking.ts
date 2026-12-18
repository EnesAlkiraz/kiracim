export interface ContractDeepLink {
  kind: 'contract';
  contractId: string;
}

export type AppDeepLink = ContractDeepLink;

export function parseDeepLink(url: string | null): AppDeepLink | null {
  if (!url) return null;
  const normalized = url.trim();
  if (normalized.length === 0) return null;

  let path: string;
  try {
    const parsed = new URL(normalized);
    path = `${parsed.hostname}${parsed.pathname}`.replace(/^\//, '');
  } catch {
    path = normalized.replace(/^kiracim:\/\//i, '');
  }

  const contractMatch = /^contract\/([^/?#]+)/i.exec(path);
  if (contractMatch?.[1]) {
    return { kind: 'contract', contractId: decodeURIComponent(contractMatch[1]) };
  }
  return null;
}

/** Bildirim payload örneği: { "screen": "contract", "contractId": "..." } */
export function parseNotificationPayload(data: Record<string, unknown>): AppDeepLink | null {
  if (data['screen'] === 'contract' && typeof data['contractId'] === 'string') {
    return { kind: 'contract', contractId: data['contractId'] };
  }
  return null;
}
