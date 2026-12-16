import {
  createPropertySchema,
  createTenantSchema,
  createUnitSchema,
  CURRENCIES,
  isValidCalendarDate,
  neutralizeFormulaText,
  normalizeTurkishSearch,
  parseMajorAmountToMinor,
  type CurrencyCode,
  type PropertyType,
} from '@kiracim/shared';
import { rangesOverlap } from './portfolio.rules.js';

export const IMPORT_HEADERS = [
  'name',
  'address_line',
  'city',
  'district',
  'property_type',
  'built_year',
  'gross_area_sqm',
  'net_area_sqm',
  'unit_number',
  'floor',
  'room_layout',
  'area_sqm',
  'tenant_full_name',
  'tenant_phone',
  'tenant_email',
  'start_date',
  'end_date',
  'monthly_rent',
  'deposit',
  'currency',
] as const;

export const IMPORT_TEMPLATE_CSV = `\uFEFF${IMPORT_HEADERS.join(',')}
Örnek Apartmanı,Atatürk Cad. No 1,İstanbul,Kadıköy,residential,1998,1200,980,1,1,2+1,85,Ayşe Yılmaz,+905551112233,ayse@ornek.invalid,2026-01-01,2026-12-31,15000,30000,TRY
`;

const MAX_IMPORT_ROWS = 500;

export interface ImportDraft {
  line: number;
  propertyKey: string;
  tenantKey: string | null;
  property: {
    name: string;
    addressLine: string;
    city: string;
    district: string;
    propertyType: PropertyType;
    builtYear: number | null;
    grossAreaSqm: number | null;
    netAreaSqm: number | null;
  };
  unit: {
    unitNumber: string;
    floor: string | null;
    roomLayout: string | null;
    areaSqm: number | null;
  } | null;
  tenant: {
    fullName: string;
    phone: string | null;
    email: string | null;
  } | null;
  tenancy: {
    startDate: string;
    endDate: string | null;
    monthlyRentMinor: number;
    depositMinor: number;
    currency: CurrencyCode;
  } | null;
}

export interface ImportRowError {
  line: number;
  message: string;
}

export interface ParsedImport {
  drafts: ImportDraft[];
  errors: ImportRowError[];
}

function parseCsvRecords(content: string): string[][] {
  const text = content
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i] ?? '';
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === ',') {
      row.push(cell);
      cell = '';
      continue;
    }
    if (ch === '\n') {
      row.push(cell);
      cell = '';
      if (row.some((value) => value.trim() !== '')) rows.push(row);
      row = [];
      continue;
    }
    cell += ch;
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((value) => value.trim() !== '')) rows.push(row);
  }
  return rows;
}

function rawCell(value: string | undefined): string {
  return (value ?? '').trim();
}

function textCell(value: string | undefined): string {
  return neutralizeFormulaText(rawCell(value));
}

function optionalText(value: string | undefined): string | null {
  const text = textCell(value);
  return text.length > 0 ? text : null;
}

function optionalRaw(value: string | undefined): string | null {
  const text = rawCell(value);
  return text.length > 0 ? text : null;
}

function optionalNumber(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number(value.replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

export function parsePortfolioCsv(content: string): ParsedImport {
  const table = parseCsvRecords(content);
  if (table.length === 0) {
    return { drafts: [], errors: [{ line: 1, message: 'Dosya boş.' }] };
  }

  const header = (table[0] ?? []).map((value) => value.trim().toLowerCase());
  if (header.join(',') !== IMPORT_HEADERS.join(',')) {
    return {
      drafts: [],
      errors: [{ line: 1, message: 'Başlık satırı şablonla aynı olmalıdır.' }],
    };
  }

  const dataRows = table.slice(1);
  if (dataRows.length === 0) {
    return { drafts: [], errors: [{ line: 2, message: 'İçe aktarılacak satır yok.' }] };
  }
  if (dataRows.length > MAX_IMPORT_ROWS) {
    return {
      drafts: [],
      errors: [{ line: 2, message: `En fazla ${MAX_IMPORT_ROWS} satır içe aktarılabilir.` }],
    };
  }

  const drafts: ImportDraft[] = [];
  const errors: ImportRowError[] = [];

  dataRows.forEach((columns, index) => {
    const line = index + 2;
    const textAt = (name: (typeof IMPORT_HEADERS)[number]) =>
      textCell(columns[IMPORT_HEADERS.indexOf(name)]);
    const rawAt = (name: (typeof IMPORT_HEADERS)[number]) =>
      rawCell(columns[IMPORT_HEADERS.indexOf(name)]);
    const propertyParsed = createPropertySchema.safeParse({
      name: textAt('name'),
      addressLine: textAt('address_line'),
      city: textAt('city'),
      district: textAt('district'),
      propertyType: rawAt('property_type'),
      builtYear: optionalNumber(optionalRaw(columns[IMPORT_HEADERS.indexOf('built_year')])),
      grossAreaSqm: optionalNumber(optionalRaw(columns[IMPORT_HEADERS.indexOf('gross_area_sqm')])),
      netAreaSqm: optionalNumber(optionalRaw(columns[IMPORT_HEADERS.indexOf('net_area_sqm')])),
    });
    if (!propertyParsed.success) {
      errors.push({ line, message: 'Mülk alanları geçersiz.' });
      return;
    }

    const unitNumber = optionalText(columns[IMPORT_HEADERS.indexOf('unit_number')]);
    const tenantName = optionalText(columns[IMPORT_HEADERS.indexOf('tenant_full_name')]);
    const startDate = optionalRaw(columns[IMPORT_HEADERS.indexOf('start_date')]);
    let unit: ImportDraft['unit'] = null;
    if (unitNumber) {
      const unitParsed = createUnitSchema.safeParse({
        unitNumber,
        floor: optionalText(columns[IMPORT_HEADERS.indexOf('floor')]),
        roomLayout: optionalText(columns[IMPORT_HEADERS.indexOf('room_layout')]),
        areaSqm: optionalNumber(optionalRaw(columns[IMPORT_HEADERS.indexOf('area_sqm')])),
      });
      if (!unitParsed.success || Number.isNaN(unitParsed.data.areaSqm ?? null)) {
        errors.push({ line, message: 'Bağımsız bölüm alanları geçersiz.' });
        return;
      }
      unit = {
        unitNumber: unitParsed.data.unitNumber,
        floor: unitParsed.data.floor ?? null,
        roomLayout: unitParsed.data.roomLayout ?? null,
        areaSqm: unitParsed.data.areaSqm ?? null,
      };
    }

    let tenant: ImportDraft['tenant'] = null;
    if (tenantName) {
      if (!unit) {
        errors.push({ line, message: 'Kiracı satırında kapı numarası zorunludur.' });
        return;
      }
      const tenantParsed = createTenantSchema.safeParse({
        fullName: tenantName,
        phone: optionalRaw(columns[IMPORT_HEADERS.indexOf('tenant_phone')]),
        email: optionalRaw(columns[IMPORT_HEADERS.indexOf('tenant_email')]),
      });
      if (!tenantParsed.success) {
        errors.push({ line, message: 'Kiracı alanları geçersiz.' });
        return;
      }
      tenant = {
        fullName: tenantParsed.data.fullName,
        phone: tenantParsed.data.phone ?? null,
        email: tenantParsed.data.email ?? null,
      };
    }

    let tenancy: ImportDraft['tenancy'] = null;
    if (startDate || tenant) {
      if (!tenant || !startDate || !isValidCalendarDate(startDate)) {
        errors.push({
          line,
          message: 'Kiracılık için kiracı ve geçerli başlangıç tarihi zorunludur.',
        });
        return;
      }
      const endDate = optionalRaw(columns[IMPORT_HEADERS.indexOf('end_date')]);
      if (endDate && (!isValidCalendarDate(endDate) || endDate < startDate)) {
        errors.push({ line, message: 'Bitiş tarihi geçersiz.' });
        return;
      }
      const currencyRaw = (
        optionalRaw(columns[IMPORT_HEADERS.indexOf('currency')]) ?? 'TRY'
      ).toUpperCase();
      if (!CURRENCIES.includes(currencyRaw as CurrencyCode)) {
        errors.push({ line, message: 'Para birimi TRY, USD veya EUR olmalıdır.' });
        return;
      }
      const rentRaw = optionalRaw(columns[IMPORT_HEADERS.indexOf('monthly_rent')]) ?? '0';
      const depositRaw = optionalRaw(columns[IMPORT_HEADERS.indexOf('deposit')]) ?? '0';
      const monthlyRentMinor = parseMajorAmountToMinor(rentRaw);
      const depositMinor = parseMajorAmountToMinor(depositRaw);
      if (monthlyRentMinor === null || depositMinor === null) {
        errors.push({ line, message: 'Kira veya depozito tutarı geçersiz.' });
        return;
      }
      tenancy = {
        startDate,
        endDate,
        monthlyRentMinor,
        depositMinor,
        currency: currencyRaw as CurrencyCode,
      };
    }

    const property = propertyParsed.data;
    const propertyKey = normalizeTurkishSearch(
      [property.name, property.addressLine, property.city, property.district].join('|'),
    );
    const tenantKey = tenant
      ? normalizeTurkishSearch([tenant.fullName, tenant.email ?? '', tenant.phone ?? ''].join('|'))
      : null;
    drafts.push({
      line,
      propertyKey,
      tenantKey,
      property: {
        name: property.name,
        addressLine: property.addressLine,
        city: property.city,
        district: property.district,
        propertyType: property.propertyType,
        builtYear: property.builtYear ?? null,
        grossAreaSqm: property.grossAreaSqm ?? null,
        netAreaSqm: property.netAreaSqm ?? null,
      },
      unit,
      tenant,
      tenancy,
    });
  });

  const seenUnits = new Map<string, ImportDraft>();
  for (const draft of drafts) {
    if (!draft.unit) continue;
    const unitKey = `${draft.propertyKey}|${normalizeTurkishSearch(draft.unit.unitNumber)}`;
    const previous = seenUnits.get(unitKey);
    if (!previous) {
      seenUnits.set(unitKey, draft);
      continue;
    }
    if (
      draft.tenancy &&
      previous.tenancy &&
      rangesOverlap(
        previous.tenancy.startDate,
        previous.tenancy.endDate,
        draft.tenancy.startDate,
        draft.tenancy.endDate,
      )
    ) {
      errors.push({ line: draft.line, message: 'Dosyada aynı bölüm için çakışan kiracılık var.' });
    } else if (!draft.tenancy || !previous.tenancy) {
      errors.push({ line: draft.line, message: 'Dosyada aynı kapı numarası yineleniyor.' });
    }
  }

  return { drafts, errors };
}
