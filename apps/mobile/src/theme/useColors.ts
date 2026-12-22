import { lightColors } from './tokens';

export type AppColors = typeof lightColors;

export function useColors(): AppColors {
  return lightColors;
}
