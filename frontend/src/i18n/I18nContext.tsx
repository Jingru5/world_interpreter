import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { resolveUiLanguage, translate, type MessageVars, type UiLanguage } from "./translate";

export interface I18nValue {
  /** Resolved UI language ("zh-CN" or "en"). */
  language: UiLanguage;
  t: (source: string, vars?: MessageVars) => string;
}

const defaultTranslate = (source: string, vars?: MessageVars) => translate(source, vars, "zh-CN");

const I18nContext = createContext<I18nValue>({
  language: "zh-CN",
  t: defaultTranslate,
});

export function I18nProvider({ language, children }: { language: string; children: ReactNode }) {
  const value = useMemo<I18nValue>(() => {
    const resolved = resolveUiLanguage(language);
    return {
      language: resolved,
      t: (source, vars) => translate(source, vars, resolved),
    };
  }, [language]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.lang = value.language;
    document.title = value.t("Look & Understand · 看见什么，就理解什么。");
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute(
        "content",
        value.t(
          "Look & Understand：拍下看不懂的菜单、商品、药品、展品或标识，自动识别场景并翻译解释。",
        ),
      );
  }, [value]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** Access the current UI language and translation helper (defaults to Simplified Chinese). */
export function useI18n(): I18nValue {
  return useContext(I18nContext);
}
