import { PORTFOLIO_MESSAGES } from './portfolio.messages.js';
import { PortfolioRuleError } from './portfolio.rules.js';

export interface ListCursor {
  sort: string;
  v: string;
  id: string;
}

export function encodeListCursor(cursor: ListCursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

export function decodeListCursor(raw: string | undefined, expectedSort: string): ListCursor | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !('sort' in parsed) ||
      !('v' in parsed) ||
      !('id' in parsed)
    ) {
      throw new Error('bad');
    }
    const sort = parsed.sort;
    const v = parsed.v;
    const id = parsed.id;
    if (typeof sort !== 'string' || typeof v !== 'string' || typeof id !== 'string') {
      throw new Error('bad');
    }
    if (sort !== expectedSort || !/^[0-9a-f-]{36}$/i.test(id)) {
      throw new Error('bad');
    }
    return { sort, v, id };
  } catch {
    throw new PortfolioRuleError('validation', PORTFOLIO_MESSAGES.badCursor);
  }
}

export function slicePage<T extends { id: string }>(
  rows: T[],
  limit: number,
  cursor: ListCursor | null,
  sort: string,
  dir: 'asc' | 'desc',
  keyOf: (row: T) => string,
): { items: T[]; nextCursor: ListCursor | null } {
  const sorted = [...rows].sort((a, b) => {
    const ka = keyOf(a);
    const kb = keyOf(b);
    const cmp = ka < kb ? -1 : ka > kb ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    return dir === 'asc' ? cmp : -cmp;
  });
  const filtered = cursor
    ? sorted.filter((row) => {
        const value = keyOf(row);
        const cmp =
          value < cursor.v
            ? -1
            : value > cursor.v
              ? 1
              : row.id < cursor.id
                ? -1
                : row.id > cursor.id
                  ? 1
                  : 0;
        return dir === 'asc' ? cmp > 0 : cmp < 0;
      })
    : sorted;
  const page = filtered.slice(0, limit);
  const hasMore = filtered.length > limit;
  const last = page[page.length - 1];
  return {
    items: page,
    nextCursor: hasMore && last ? { sort, v: keyOf(last), id: last.id } : null,
  };
}
