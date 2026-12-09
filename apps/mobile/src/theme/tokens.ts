export const lightColors = {
  bgCanvas: '#F8FAFC',
  bgSurface: '#FFFFFF',
  bgSubtle: '#F1F5F9',
  borderDefault: '#CBD5E1',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#526071',
  accentPrimary: '#0F766E',
  accentOnPrimary: '#FFFFFF',
  accentSoft: '#E6F4F1',
  accentOnSoft: '#115E59',
  statusSuccessFg: '#166534',
  statusSuccessBg: '#DCFCE7',
  statusWarningFg: '#92400E',
  statusWarningBg: '#FEF3C7',
  statusDangerFg: '#B91C1C',
  statusDangerBg: '#FEE2E2',
  statusInfoFg: '#1E40AF',
  statusInfoBg: '#DBEAFE',
} as const;

export const darkColors = {
  bgCanvas: '#0B1120',
  bgSurface: '#111827',
  bgSubtle: '#1E293B',
  borderDefault: '#334155',
  textPrimary: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  accentPrimary: '#2DD4BF',
  accentOnPrimary: '#042F2E',
  accentSoft: '#134E4A',
  accentOnSoft: '#99F6E4',
  statusSuccessFg: '#86EFAC',
  statusSuccessBg: '#14532D',
  statusWarningFg: '#FDE68A',
  statusWarningBg: '#451A03',
  statusDangerFg: '#FCA5A5',
  statusDangerBg: '#450A0A',
  statusInfoFg: '#93C5FD',
  statusInfoBg: '#1E3A8A',
} as const;

export const space = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
} as const;

export const typography = {
  titleLg: { fontSize: 22, lineHeight: 28, fontWeight: '600' as const },
  titleMd: { fontSize: 17, lineHeight: 24, fontWeight: '600' as const },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' as const },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '600' as const },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '400' as const },
} as const;

export const borderWidth = {
  hairline: 1,
} as const;

export const touchTarget = {
  minHeight: 48,
} as const;
