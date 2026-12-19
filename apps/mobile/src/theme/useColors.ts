import { useColorScheme } from 'react-native';
import { darkColors, lightColors } from './tokens';

export type AppColors = typeof lightColors | typeof darkColors;

export function useColors(): AppColors {
  return useColorScheme() === 'dark' ? darkColors : lightColors;
}
