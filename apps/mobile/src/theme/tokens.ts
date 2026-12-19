export const lightColors = {
  bgCanvas: '#F4F7FB',
  bgSurface: '#FFFFFF',
  bgSubtle: '#EEF3F8',
  borderDefault: '#D7E0EA',
  textPrimary: '#0B1220',
  textSecondary: '#475569',
  textMuted: '#64748B',
  accentPrimary: '#0F766E',
  accentOnPrimary: '#FFFFFF',
  accentSoft: '#E6F7F4',
  accentOnSoft: '#115E59',
  overlay: 'rgba(11, 18, 32, 0.48)',
  tabBar: '#FFFFFF',
  statusSuccessFg: '#166534',
  statusSuccessBg: '#DCFCE7',
  statusWarningFg: '#9A3412',
  statusWarningBg: '#FFEDD5',
  statusDangerFg: '#B91C1C',
  statusDangerBg: '#FEE2E2',
  statusInfoFg: '#1E40AF',
  statusInfoBg: '#DBEAFE',
} as const;

export const darkColors = {
  bgCanvas: '#0B1220',
  bgSurface: '#121A2B',
  bgSubtle: '#1B2538',
  borderDefault: '#2A3850',
  textPrimary: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  accentPrimary: '#2DD4BF',
  accentOnPrimary: '#042F2E',
  accentSoft: '#134E4A',
  accentOnSoft: '#99F6E4',
  overlay: 'rgba(2, 6, 16, 0.64)',
  tabBar: '#0E1626',
  statusSuccessFg: '#86EFAC',
  statusSuccessBg: '#14532D',
  statusWarningFg: '#FDBA74',
  statusWarningBg: '#7C2D12',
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

export const layout = {
  headerHeight: 52,
  tabBarHeight: 64,
  fabSize: 56,
  screenGutter: 16,
} as const;
