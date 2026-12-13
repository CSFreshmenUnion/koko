import * as React from "react";
import en from "@/wab/client/locales/en.json";
import ja from "@/wab/client/locales/ja.json";

export type StudioLanguage = "en" | "ja";

const LANGUAGE_STORAGE_KEY = "plasmic-studio-language";

function getStoredLanguage(): StudioLanguage {
  try {
    return localStorage.getItem(LANGUAGE_STORAGE_KEY) === "en" ? "en" : "ja";
  } catch {
    return "ja";
  }
}

export function getPreferredStudioLanguage(): StudioLanguage {
  return getStoredLanguage();
}

const messages = { en, ja };
const messageResources: Record<StudioLanguage, Record<string, string>> = messages;

type LocaleMessageKey = keyof typeof messages.en;
type PluralBaseKey<K extends string = LocaleMessageKey> = K extends `${infer Base}_${"one" | "other"}`
  ? Base
  : never;
type MessageKey = LocaleMessageKey | PluralBaseKey<LocaleMessageKey>;
type I18nContextValue = {
  language: StudioLanguage;
  setLanguage: (language: StudioLanguage) => void;
  t: (key: MessageKey, values?: Record<string, string | number>) => string;
};

const defaultI18nContext: I18nContextValue = {
  language: "ja",
  setLanguage: () => undefined,
  t: (key) => messages.ja[key as LocaleMessageKey] ?? messages.en[key as LocaleMessageKey] ?? key,
};
const I18nContext = React.createContext<I18nContextValue>(defaultI18nContext);

export function formatStudioMessage(
  language: StudioLanguage,
  key: string,
  values: Record<string, string | number> = {},
  resources = messageResources,
) {
  const count = values.count;
  const pluralSuffix =
    count === undefined
      ? undefined
      : new Intl.PluralRules(language).select(Number(count));
  const pluralKey = pluralSuffix ? `${key}_${pluralSuffix}` : undefined;
  const template =
    (pluralKey && resources[language][pluralKey]) ||
    resources[language][key] ||
    (pluralKey && resources.en[pluralKey]) ||
    resources.en[key] ||
    key;
  return Object.entries(values).reduce(
    (text, [name, replacement]) =>
      text.replaceAll(`{{${name}}}`, String(replacement)),
    template,
  );
}

export function StudioI18nProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = React.useState<StudioLanguage>(getStoredLanguage);

  const setLanguage = React.useCallback((next: StudioLanguage) => {
    setLanguageState(next);
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
    } catch {
      // Language preference remains available for this session.
    }
  }, []);

  React.useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const value = React.useMemo<I18nContextValue>(
    () => ({
      language,
      setLanguage,
      t: (key, values) => formatStudioMessage(language, key, values),
    }),
    [language, setLanguage],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** Non-hook accessor for plain functions and class components. */
export function getStudioI18n(): Pick<I18nContextValue, "language" | "t"> {
  const language = getStoredLanguage();
  return {
    language,
    t: (key, values) => formatStudioMessage(language, key, values),
  };
}

export function useStudioI18n() {
  const context = React.useContext(I18nContext);
  // Some legacy dialogs create a separate React root. In those roots, honor
  // the same persisted language even though they cannot inherit the provider.
  return context === defaultI18nContext
    ? { ...defaultI18nContext, language: getStoredLanguage() }
    : context;
}

/** Translate a known Studio-owned label at shared control boundaries. */
export function translateStudioLabel(
  label: React.ReactNode,
  language: StudioLanguage,
): React.ReactNode {
  if (language !== "ja" || typeof label !== "string") {
    return label;
  }
  const key = (Object.keys(messages.en) as MessageKey[]).find(
    (candidate) => messages.en[candidate] === label,
  );
  return key ? messages.ja[key] ?? label : label;
}

export function StudioLanguageSwitcher() {
  const { language, setLanguage, t } = useStudioI18n();
  return (
    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12 }}>
      {t("editor.language.label")}
      <select
        aria-label={t("editor.language.label")}
        value={language}
        onChange={(event) => setLanguage(event.target.value as StudioLanguage)}
      >
        <option value="en">{t("editor.language.english")}</option>
        <option value="ja">{t("editor.language.japanese")}</option>
      </select>
    </label>
  );
}
