import { DEFAULT_LOCALE, LOCALES, type Locale } from "@repo/config";
import { t as translate, type UiKey } from "@repo/voice";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

const STORAGE_KEY = "locale";

type I18n = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: UiKey, params?: Record<string, string | number>) => string;
};

const I18nContext = createContext<I18n | null>(null);

/** The saved locale if valid, else the default (vi). */
export function storedLocale(storage: Pick<Storage, "getItem"> | undefined): Locale {
  const saved = storage?.getItem(STORAGE_KEY);
  return LOCALES.find((l) => l === saved) ?? DEFAULT_LOCALE;
}

export function I18nProvider({
  initialLocale,
  children,
}: {
  initialLocale: Locale;
  children: ReactNode;
}) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    if (typeof localStorage !== "undefined") localStorage.setItem(STORAGE_KEY, next);
  }, []);
  // Keep <html lang> in step with the active locale, including the one restored at start-up.
  useEffect(() => {
    if (typeof document !== "undefined") document.documentElement.lang = locale;
  }, [locale]);
  const value = useMemo<I18n>(
    () => ({ locale, setLocale, t: (key, params) => translate(locale, key, params) }),
    [locale, setLocale],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const value = useContext(I18nContext);
  if (value === null) throw new Error("useI18n outside I18nProvider");
  return value;
}
