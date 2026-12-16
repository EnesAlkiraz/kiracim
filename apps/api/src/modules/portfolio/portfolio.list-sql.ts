export type SortDir = 'asc' | 'desc';

interface CursorArgs {
  accountId: string;
  includeArchived: boolean;
  like: string | null;
  cursorValue: string | null;
  cursorId: string | null;
  limit: number;
  sortDir: SortDir;
}

function archivedSql(includeArchived: boolean): string {
  return includeArchived ? 'TRUE' : 'archived_at IS NULL';
}

function sortSql(
  column: 'created_at' | 'sort_name' | 'sort_city' | 'sort_label',
  dir: SortDir,
): {
  order: string;
  predicate: string;
} {
  const direction = dir === 'asc' ? 'ASC' : 'DESC';
  const cmp = dir === 'asc' ? '>' : '<';
  const cast = column === 'created_at' ? 'timestamptz' : 'text';
  return {
    order: `${column} ${direction}, id ${direction}`,
    predicate: `($CURSOR::${cast} IS NULL OR (${column}, id) ${cmp} ($CURSOR::${cast}, $CURSOR_ID::uuid))`,
  };
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function applyCursorPlaceholders(predicate: string, valueIndex: number, idIndex: number): string {
  return predicate.replaceAll('$CURSOR_ID', `$${idIndex}`).replaceAll('$CURSOR', `$${valueIndex}`);
}

const PROPERTY_SELECT = `
  id::text AS id,
  import_batch_id::text AS import_batch_id,
  name, address_line, city, district, property_type, built_year,
  gross_area_sqm::float8 AS gross_area_sqm,
  net_area_sqm::float8 AS net_area_sqm,
  description, search_normalized, sort_name, sort_city, version,
  created_at, updated_at, archived_at`;

export function propertyListQuery(
  args: CursorArgs & {
    city: string | null;
    propertyType: string | null;
    sortBy: 'createdAt' | 'name' | 'city';
  },
): { text: string; values: unknown[] } {
  const column =
    args.sortBy === 'name' ? 'sort_name' : args.sortBy === 'city' ? 'sort_city' : 'created_at';
  const sort = sortSql(column, args.sortDir);
  const text = `
    SELECT ${PROPERTY_SELECT}
    FROM properties
    WHERE account_id = $1
      AND ${archivedSql(args.includeArchived)}
      AND ($2::text IS NULL OR sort_city = $2)
      AND ($3::text IS NULL OR property_type = $3)
      AND ($4::text IS NULL OR search_normalized LIKE $4 ESCAPE '\\')
      AND ${applyCursorPlaceholders(sort.predicate, 5, 6)}
    ORDER BY ${sort.order}
    LIMIT $7
  `;
  return {
    text,
    values: [
      args.accountId,
      args.city,
      args.propertyType,
      args.like,
      args.cursorValue,
      args.cursorId,
      args.limit,
    ],
  };
}

export function unitListQuery(
  args: CursorArgs & {
    propertyId: string | null;
    occupancyStatus: string | null;
    sortBy: 'createdAt' | 'unitNumber';
  },
): { text: string; values: unknown[] } {
  const column = args.sortBy === 'unitNumber' ? 'sort_label' : 'created_at';
  const sort = sortSql(column, args.sortDir);
  const text = `
    SELECT
      id::text AS id,
      property_id::text AS property_id,
      import_batch_id::text AS import_batch_id,
      unit_number, floor, room_layout,
      area_sqm::float8 AS area_sqm,
      occupancy_status, notes, search_normalized, sort_label, version,
      created_at, updated_at, archived_at
    FROM units
    WHERE account_id = $1
      AND ${archivedSql(args.includeArchived)}
      AND ($2::uuid IS NULL OR property_id = $2::uuid)
      AND ($3::text IS NULL OR occupancy_status = $3)
      AND ($4::text IS NULL OR search_normalized LIKE $4 ESCAPE '\\')
      AND ${applyCursorPlaceholders(sort.predicate, 5, 6)}
    ORDER BY ${sort.order}
    LIMIT $7
  `;
  return {
    text,
    values: [
      args.accountId,
      args.propertyId,
      args.occupancyStatus,
      args.like,
      args.cursorValue,
      args.cursorId,
      args.limit,
    ],
  };
}

export function tenantListQuery(args: CursorArgs & { sortBy: 'createdAt' | 'fullName' }): {
  text: string;
  values: unknown[];
} {
  const column = args.sortBy === 'fullName' ? 'sort_name' : 'created_at';
  const sort = sortSql(column, args.sortDir);
  const text = `
    SELECT
      id::text AS id,
      import_batch_id::text AS import_batch_id,
      full_name, phone, email, notes, search_normalized, sort_name, version,
      created_at, updated_at, archived_at
    FROM tenants
    WHERE account_id = $1
      AND ${archivedSql(args.includeArchived)}
      AND ($2::text IS NULL OR search_normalized LIKE $2 ESCAPE '\\')
      AND ${applyCursorPlaceholders(sort.predicate, 3, 4)}
    ORDER BY ${sort.order}
    LIMIT $5
  `;
  return {
    text,
    values: [args.accountId, args.like, args.cursorValue, args.cursorId, args.limit],
  };
}
