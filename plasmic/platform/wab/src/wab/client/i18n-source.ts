import { getPreferredStudioLanguage } from "@/wab/client/i18n";
import en from "@/wab/client/locales/en.json";
import jaSourceApp from "@/wab/client/locales/ja-source-app.json";
import jaSourceEditor from "@/wab/client/locales/ja-source-editor.json";
import jaSourceExtra from "@/wab/client/locales/ja-source-extra.json";
import jaSourceMisc from "@/wab/client/locales/ja-source-misc.json";
import jaSourceRoot from "@/wab/client/locales/ja-source-root.json";
import jaSourceShortcuts from "@/wab/client/locales/ja-source-shortcuts.json";
import jaSourceSidebar from "@/wab/client/locales/ja-source-sidebar.json";
import jaSource from "@/wab/client/locales/ja-source.json";
import ja from "@/wab/client/locales/ja.json";

const dictionary = new Map<string, string>();
const jaByKey: Record<string, string> = ja;
for (const [key, source] of Object.entries(en)) {
  const translated = jaByKey[key];
  if (translated && translated !== source) {
    dictionary.set(source, translated);
  }
}
for (const resource of [
  jaSource,
  jaSourceSidebar,
  jaSourceEditor,
  jaSourceApp,
  jaSourceMisc,
  jaSourceShortcuts,
  jaSourceRoot,
  jaSourceExtra,
]) {
  for (const [source, translated] of Object.entries<string>(resource)) {
    dictionary.set(source, translated);
  }
}

/** Translate a Studio-owned UI string, keyed by its English source text. */
export function trStudio(source: string): string {
  return getPreferredStudioLanguage() === "ja"
    ? dictionary.get(source) ?? source
    : source;
}
