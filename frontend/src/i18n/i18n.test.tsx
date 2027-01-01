import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { I18nProvider, resolveUiLanguage, translate, useI18n } from "./index";

function Probe() {
  const { language, t } = useI18n();
  return (
    <div>
      <span data-testid="language">{language}</span>
      <span data-testid="greeting">{t("看见什么，就理解什么。")}</span>
      <span data-testid="count">{t("{n} 张", { n: 3 })}</span>
      <span data-testid="missing">{t("没有翻译的字符串")}</span>
    </div>
  );
}

describe("i18n", () => {
  it("resolves bundled UI languages with Simplified Chinese as the fallback", () => {
    expect(resolveUiLanguage("zh-CN")).toBe("zh-CN");
    expect(resolveUiLanguage("en")).toBe("en");
    expect(resolveUiLanguage("en-US")).toBe("en");
    expect(resolveUiLanguage("ja")).toBe("zh-CN");
    expect(resolveUiLanguage(undefined)).toBe("zh-CN");
  });

  it("translates and interpolates English messages, falling back to the source string", () => {
    expect(translate("看见什么，就理解什么。", undefined, "zh-CN")).toBe("看见什么，就理解什么。");
    expect(translate("看见什么，就理解什么。", undefined, "en")).toBe("See it. Understand it.");
    expect(translate("{n} 张", { n: 4 }, "en")).toBe("4 photos");
    expect(translate("没有翻译的字符串", undefined, "en")).toBe("没有翻译的字符串");
  });

  it("defaults to Simplified Chinese without a provider and switches with I18nProvider", () => {
    const { unmount } = render(<Probe />);
    expect(screen.getByTestId("language")).toHaveTextContent("zh-CN");
    expect(screen.getByTestId("greeting")).toHaveTextContent("看见什么，就理解什么。");
    expect(screen.getByTestId("count")).toHaveTextContent("3 张");
    unmount();

    render(
      <I18nProvider language="en">
        <Probe />
      </I18nProvider>,
    );
    expect(screen.getByTestId("language")).toHaveTextContent("en");
    expect(screen.getByTestId("greeting")).toHaveTextContent("See it. Understand it.");
    expect(screen.getByTestId("count")).toHaveTextContent("3 photos");
    expect(screen.getByTestId("missing")).toHaveTextContent("没有翻译的字符串");
  });

  it("updates the document language and title while the provider is mounted", () => {
    render(
      <I18nProvider language="en">
        <Probe />
      </I18nProvider>,
    );
    expect(document.documentElement.lang).toBe("en");
    expect(document.title).toBe("Look & Understand · See it. Understand it.");
  });
});
