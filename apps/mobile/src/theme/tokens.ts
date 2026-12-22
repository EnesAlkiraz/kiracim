export const lightColors = {
  bgCanvas: '#F4F7FB',
  bgSurface: '#FFFFFF',
  bgSubtle: '#EEF3F8',
  borderDefault: '#E5ECF5',
  textPrimary: '#0F172A',
  textSecondary: '#64748B',
  textMuted: '#94A3B8',
  accentPrimary: '#1D6BFF',
  accentPressed: '#0F4FD6',
  accentOnPrimary: '#FFFFFF',
  accentSoft: '#EAF2FF',
  accentOnSoft: '#0F4FD6',
  overlay: 'rgba(15, 23, 42, 0.40)',
  tabBar: '#FFFFFF',
  statusSuccessFg: '#15803D',
  statusSuccessBg: '#DCFCE7',
  statusWarningFg: '#B45309',
  statusWarningBg: '#FEF3C7',
  statusDangerFg: '#B91C1C',
  statusDangerBg: '#FEE2E2',
  statusInfoFg: '#1D4ED8',
  statusInfoBg: '#DBEAFE',
  statusVacantFg: '#475569',
  statusVacantBg: '#F1F5F9',
} as const;

export const darkColors = lightColors;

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
  fabSize: 52,
  screenGutter: 16,
  scrollBottomPad: 128,
} as const;

export const shadow = {
  card: {
    shadowColor: '#0F172A',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
} as const;
