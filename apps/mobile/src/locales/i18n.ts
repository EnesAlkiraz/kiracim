import { tr } from './tr';

export type LocaleCode = 'tr-TR';

export const defaultLocale: LocaleCode = 'tr-TR';

const catalogs = {
  'tr-TR': tr,
} as const;

export type AppStrings = (typeof catalogs)[LocaleCode];

let activeLocale: LocaleCode = defaultLocale;

export function getLocale(): LocaleCode {
  return activeLocale;
}

export function setLocale(locale: LocaleCode): void {
  activeLocale = locale;
}

export function strings(): AppStrings {
  return catalogs[activeLocale];
}

/** Yeni dil eklemek için `catalogs` ve `LocaleCode` genişletilir. */
export const i18n = {
  defaultLocale,
  getLocale,
  setLocale,
  strings,
} as const;
