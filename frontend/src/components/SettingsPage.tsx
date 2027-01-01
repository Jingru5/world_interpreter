import {
  isValidApiKeyFormat,
  normalizeApiKey,
  type ExplanationStyle,
  type PublicConfig,
  type UserContextPreferences,
} from "@look-understand/shared";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n";
import { fetchHealth, verifyApiKey } from "../lib/api";
import { describeError } from "../lib/errors";
import { cx } from "../lib/format";
import { LocationError, locateDevice } from "../lib/geolocation";
import {
  describeResolvedLocation,
  formatLocationLabel,
  resolveLocation,
  type ManualLocation,
  type ResponseFontSize,
  type Settings,
} from "../lib/settings";
import { HistoryIcon, InfoIcon, KeyIcon, PinIcon, SlidersIcon, TextSizeIcon, TrashIcon } from "./Icons";
import { Toggle } from "./Toggle";
import styles from "./SettingsPage.module.css";

export interface SettingsPageProps {
  config: PublicConfig;
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  updatePreferences: (patch: Partial<UserContextPreferences>) => void;
  setManualLocation: (patch: Partial<ManualLocation>) => void;
  historyCount: number;
  onClearHistory: () => Promise<void> | void;
}

type Tone = "info" | "success" | "error";
type PreferenceToggleKey = Exclude<keyof UserContextPreferences, "explanationStyle">;

interface StatusNote {
  tone: Tone;
  text: string;
}

const API_KEY_FORMAT_ERROR = "密钥格式看起来不正确，应为 20–200 位字母、数字、点（.）、下划线或连字符。";
const API_KEY_HELP_URL = "https://aistudio.google.com/apikey";

const STYLE_OPTIONS: { value: ExplanationStyle; label: string; hint: string }[] = [
  { value: "simple", label: "简洁", hint: "只讲最关键的信息" },
  { value: "normal", label: "标准", hint: "信息量与可读性平衡" },
  { value: "detailed", label: "详细", hint: "补充更多背景与细节" },
];

const FONT_SIZE_OPTIONS: { value: ResponseFontSize; label: string; hint: string }[] = [
  { value: "normal", label: "标准", hint: "默认字号" },
  { value: "large", label: "大号", hint: "更易阅读" },
  { value: "xlarge", label: "特大", hint: "适合长辈" },
];

const COUNTRY_OPTIONS_EN = [
  "China", "Japan", "South Korea", "Thailand", "Singapore", "Malaysia", "Vietnam", "Indonesia", "Philippines", "India",
  "United Arab Emirates", "Turkey", "Israel", "Saudi Arabia", "United States", "Canada", "Mexico", "Brazil", "Argentina", "Chile",
  "Peru", "Colombia", "United Kingdom", "Ireland", "France", "Germany", "Italy", "Spain", "Portugal", "Netherlands",
  "Belgium", "Switzerland", "Austria", "Sweden", "Norway", "Denmark", "Finland", "Iceland", "Poland", "Czechia",
  "Hungary", "Greece", "Russia", "Ukraine", "Egypt", "Morocco", "South Africa", "Kenya", "Nigeria", "Australia",
  "New Zealand", "Fiji", "Hong Kong", "Macao", "Taiwan",
];

const PREFERENCE_TOGGLES: { key: PreferenceToggleKey; label: string; description: string }[] = [
  {
    key: "culturalContext",
    label: "文化背景",
    description: "结合当地习惯、饮食文化与礼仪来解释看到的内容。",
  },
  {
    key: "dateTimeAwareness",
    label: "日期与时间",
    description: "结合设备当前的日期与时间，理解营业时间、时效标识等信息。",
  },
  {
    key: "seasonalContext",
    label: "季节感知",
    description: "结合当地当前季节，解释当季食材、动植物或商品。",
  },
  {
    key: "localEvents",
    label: "当地活动",
    description: "仅在能可靠判断时，提及当地可能正在进行的节日或活动（不确定时不会提及）。",
  },
];

/** Common country names offered as datalist suggestions for manual location. */
const COUNTRY_OPTIONS = [
  "中国", "日本", "韩国", "泰国", "新加坡", "马来西亚", "越南", "印度尼西亚", "菲律宾", "印度",
  "阿联酋", "土耳其", "以色列", "沙特阿拉伯", "美国", "加拿大", "墨西哥", "巴西", "阿根廷", "智利",
  "秘鲁", "哥伦比亚", "英国", "爱尔兰", "法国", "德国", "意大利", "西班牙", "葡萄牙", "荷兰",
  "比利时", "瑞士", "奥地利", "瑞典", "挪威", "丹麦", "芬兰", "冰岛", "波兰", "捷克",
  "匈牙利", "希腊", "俄罗斯", "乌克兰", "埃及", "摩洛哥", "南非", "肯尼亚", "尼日利亚", "澳大利亚",
  "新西兰", "斐济", "中国香港", "中国澳门", "中国台湾",
];

export function SettingsPage({
  config,
  settings,
  updateSettings,
  updatePreferences,
  setManualLocation,
  historyCount,
  onClearHistory,
}: SettingsPageProps) {
  const { language, t } = useI18n();
  const [locating, setLocating] = useState(false);
  const [locationNote, setLocationNote] = useState<StatusNote | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [historyNote, setHistoryNote] = useState<StatusNote | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [healthNote, setHealthNote] = useState<StatusNote | null>(null);
  const [apiKeyDraft, setApiKeyDraft] = useState(settings.apiKey);
  const [showApiKey, setShowApiKey] = useState(false);
  const [apiKeyNote, setApiKeyNote] = useState<StatusNote | null>(null);
  const [testingKey, setTestingKey] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const resolved = resolveLocation(settings);
  const languageOptions = config.targetLanguages.some((language) => language.code === settings.targetLanguage)
    ? config.targetLanguages
    : [...config.targetLanguages, { code: settings.targetLanguage, label: settings.targetLanguage }];
  const detected = settings.detectedLocation;

  const handleLocate = async () => {
    if (locating) return;
    setLocating(true);
    setLocationNote({ tone: "info", text: t("正在获取当前位置…") });
    try {
      const { place } = await locateDevice({ language });
      if (!mountedRef.current) return;
      updateSettings({
        detectedLocation: {
          country: place.country,
          countryCode: place.countryCode,
          region: place.region,
          ...(place.city ? { city: place.city } : {}),
          detectedAt: Date.now(),
        },
      });
      setLocationNote({
        tone: "success",
        text: t("位置已更新为：{location}。", { location: formatLocationLabel(place) }),
      });
    } catch (error) {
      if (!mountedRef.current) return;
      const text =
        error instanceof LocationError
          ? t(error.message)
          : t("获取位置失败，请稍后重试或手动填写位置。");
      setLocationNote({ tone: "error", text });
    } finally {
      if (mountedRef.current) setLocating(false);
    }
  };

  const handleConfirmClear = async () => {
    if (confirmBusy) return;
    setConfirmBusy(true);
    try {
      await onClearHistory();
      if (!mountedRef.current) return;
      setConfirmClear(false);
      setHistoryNote({ tone: "success", text: t("历史记录已清除。") });
    } finally {
      if (mountedRef.current) setConfirmBusy(false);
    }
  };

  const handleCheckHealth = async () => {
    if (checkingHealth) return;
    setCheckingHealth(true);
    setHealthNote({ tone: "info", text: t("正在检查服务状态…") });
    try {
      const health = await fetchHealth();
      if (!mountedRef.current) return;
      if (health.status === "ok") {
        setHealthNote({ tone: "success", text: t("服务运行正常。") });
      } else {
        setHealthNote({ tone: "error", text: t("服务状态异常，请稍后重试。") });
      }
    } catch (error) {
      if (!mountedRef.current) return;
      setHealthNote({ tone: "error", text: describeError(error, "analyze", language).message });
    } finally {
      if (mountedRef.current) setCheckingHealth(false);
    }
  };

  const handleSaveApiKey = () => {
    const normalized = normalizeApiKey(apiKeyDraft);
    if (!normalized) {
      setApiKeyNote({ tone: "error", text: t("请先填写 Gemini API 密钥。") });
      return;
    }
    if (!isValidApiKeyFormat(normalized)) {
      setApiKeyNote({ tone: "error", text: t(API_KEY_FORMAT_ERROR) });
      return;
    }
    updateSettings({ apiKey: normalized });
    setApiKeyDraft(normalized);
    setApiKeyNote({ tone: "success", text: t("密钥已保存到本机浏览器。") });
  };

  const handleClearApiKey = () => {
    updateSettings({ apiKey: "" });
    setApiKeyDraft("");
    setShowApiKey(false);
    setApiKeyNote({ tone: "info", text: t("已清除保存的密钥。") });
  };

  const handleTestApiKey = async () => {
    if (testingKey) return;
    const candidate = normalizeApiKey(apiKeyDraft) || settings.apiKey;
    if (!candidate) {
      setApiKeyNote({ tone: "error", text: t("请先填写或保存 Gemini API 密钥，再测试。") });
      return;
    }
    if (!isValidApiKeyFormat(candidate)) {
      setApiKeyNote({ tone: "error", text: t(API_KEY_FORMAT_ERROR) });
      return;
    }
    const testingSavedKey = candidate === settings.apiKey;
    setTestingKey(true);
    setApiKeyNote({ tone: "info", text: t("正在验证密钥…") });
    try {
      const result = await verifyApiKey(candidate);
      if (!mountedRef.current) return;
      if (result.valid) {
        setApiKeyNote({
          tone: "success",
          text: testingSavedKey
            ? t("密钥有效，可以正常使用。")
            : t("密钥有效。点击「保存」后即可用于分析。"),
        });
      } else {
        setApiKeyNote({ tone: "error", text: t("密钥验证未通过，请检查密钥后重试。") });
      }
    } catch (error) {
      if (!mountedRef.current) return;
      setApiKeyNote({ tone: "error", text: describeError(error, "analyze", language).message });
    } finally {
      if (mountedRef.current) setTestingKey(false);
    }
  };

  const togglePreference = (key: PreferenceToggleKey, value: boolean) => {
    updatePreferences({ [key]: value } as Partial<Pick<UserContextPreferences, PreferenceToggleKey>>);
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <span className={styles.kicker}>{t("偏好与位置")}</span>
        <h1 className={styles.title}>{t("设置")}</h1>
        <p className={styles.subtitle}>
          {t("让解读更贴合你所在的位置、时间和习惯。所有设置只保存在本机浏览器。")}
        </p>
      </header>

      <section className={styles.card} aria-labelledby="settings-apikey">
        <div className={styles.cardHead}>
          <span className={styles.cardIcon} aria-hidden="true">
            <KeyIcon width={17} height={17} />
          </span>
          <h2 id="settings-apikey" className={styles.cardTitle}>
            {t("AI 密钥")}
          </h2>
        </div>
        <p className={styles.bodyText}>
          {t("图片解读与追问都使用你自己的 Gemini API 密钥。本站不提供共享密钥，请先在 Google AI Studio 创建密钥，再粘贴到下方。")}
        </p>
        <div className={styles.keyField}>
          <label className={styles.fieldLabel} htmlFor="settings-apikey-input">
            {t("Gemini API 密钥")}
          </label>
          <div className={styles.keyRow}>
            <input
              id="settings-apikey-input"
              className={cx(styles.input, styles.keyInput)}
              type={showApiKey ? "text" : "password"}
              value={apiKeyDraft}
              onChange={(event) => setApiKeyDraft(event.currentTarget.value)}
              placeholder={t("粘贴你的 Gemini API 密钥")}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              aria-describedby="settings-apikey-status"
            />
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => setShowApiKey((visible) => !visible)}
              aria-pressed={showApiKey}
            >
              {showApiKey ? t("隐藏") : t("显示")}
            </button>
          </div>
        </div>
        <div className={styles.keyActions}>
          <button type="button" className={styles.primaryButton} onClick={handleSaveApiKey}>
            {t("保存")}
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => void handleTestApiKey()}
            disabled={testingKey}
          >
            {testingKey ? t("正在测试…") : t("测试密钥")}
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={handleClearApiKey}
            disabled={!settings.apiKey && !apiKeyDraft}
          >
            {t("清除")}
          </button>
        </div>
        <p id="settings-apikey-status" className={styles.keyStatus} role="status">
          {settings.apiKey
            ? t("已保存密钥：••••••••{last4}（仅保存在本机浏览器）", {
                last4: settings.apiKey.slice(-4),
              })
            : t("尚未保存密钥，暂时无法分析图片。")}
        </p>
        {apiKeyNote ? (
          <p
            className={cx(styles.note, styles[apiKeyNote.tone])}
            role={apiKeyNote.tone === "error" ? "alert" : "status"}
          >
            {apiKeyNote.text}
          </p>
        ) : null}
        <p className={styles.hint}>
          {t("还没有密钥？")}{" "}
          <a className={styles.link} href={API_KEY_HELP_URL} target="_blank" rel="noopener noreferrer">
            {t("前往 Google AI Studio 获取")}
          </a>
        </p>
        <ul className={styles.keyCaveats}>
          <li>{t("密钥只保存在这台设备的浏览器（localStorage）中；设备解锁时他人仍可能读取，请勿在共用设备上保存。")}</li>
          <li>{t("建议为密钥单独创建 Google Cloud 项目，并设置配额或预算上限。")}</li>
          <li>{t("请不要给密钥设置「网站引用来源（HTTP referrer）」或「IP 地址」限制，因为请求由服务端 Worker 转发。")}</li>
          <li>{t("密钥仅随当次 AI 请求通过 HTTPS 发送到本站服务端并转发给 Gemini，不会被记录或保存。")}</li>
        </ul>
      </section>

      <section className={styles.card} aria-labelledby="settings-language">
        <div className={styles.cardHead}>
          <h2 id="settings-language" className={styles.cardTitle}>
            {t("应用与翻译语言")}
          </h2>
        </div>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{t("界面语言与翻译/解释语言")}</span>
          <select
            className={styles.select}
            value={settings.targetLanguage}
            onChange={(event) => updateSettings({ targetLanguage: event.currentTarget.value })}
          >
            {languageOptions.map((option) => (
              <option key={option.code} value={option.code}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <p className={styles.hint}>
          {t("界面文字以及识别结果、追问回答、沟通卡翻译都使用所选语言（默认简体中文）。识别原文仍保留原语言。")}
        </p>
      </section>

      <section className={styles.card} aria-labelledby="settings-fontsize">
        <div className={styles.cardHead}>
          <span className={styles.cardIcon} aria-hidden="true">
            <TextSizeIcon width={17} height={17} />
          </span>
          <h2 id="settings-fontsize" className={styles.cardTitle}>
            {t("字体大小")}
          </h2>
        </div>
        <p className={styles.bodyText}>
          {t("调整识别结果与追问回答的文字大小，视力不佳或长辈阅读时可以调大。")}
        </p>
        <div className={styles.styleBlock}>
          <span className={styles.fieldLabel} id="response-font-size-label">
            {t("AI 回复字体大小")}
          </span>
          <div className={styles.segmented} role="radiogroup" aria-labelledby="response-font-size-label">
            {FONT_SIZE_OPTIONS.map((option) => {
              const selected = settings.responseFontSize === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={cx(styles.segment, selected && styles.segmentActive)}
                  onClick={() => updateSettings({ responseFontSize: option.value })}
                >
                  <span className={styles.segmentLabel}>{t(option.label)}</span>
                  <span className={styles.segmentHint}>{t(option.hint)}</span>
                </button>
              );
            })}
          </div>
        </div>
        <p className={styles.fontPreview} data-size={settings.responseFontSize} aria-label={t("字号预览")}>
          {t("示例：这是一段识别结果，方便您看清每一个字。")}
        </p>
        <p className={styles.hint}>
          {t("仅改变识别结果与追问回答在屏幕上的显示大小，不会发送给 AI，也不影响识别内容。")}
        </p>
      </section>

      <section className={styles.card} aria-labelledby="settings-location">
        <div className={styles.cardHead}>
          <span className={styles.cardIcon} aria-hidden="true">
            <PinIcon width={17} height={17} />
          </span>
          <h2 id="settings-location" className={styles.cardTitle}>
            {t("位置")}
          </h2>
        </div>

        <Toggle
          label={t("自动定位位置")}
          checked={settings.autoDetect}
          onChange={(value) => updateSettings({ autoDetect: value })}
          description={t(
            "使用设备所在的国家 / 城市来判断文化背景与季节。只有你点击“获取当前位置”或已授权定位时才会读取位置。",
          )}
        />

        <div className={styles.locateRow}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => void handleLocate()}
            disabled={locating}
          >
            {locating ? t("正在定位…") : t("获取当前位置")}
          </button>
          {detected ? (
            <span className={styles.detectedText}>
              {t("上次定位：{location}", { location: formatLocationLabel(detected) })}
            </span>
          ) : null}
        </div>
        {locationNote ? (
          <p
            className={cx(styles.note, styles[locationNote.tone])}
            role={locationNote.tone === "error" ? "alert" : "status"}
          >
            {locationNote.text}
          </p>
        ) : null}

        <div className={styles.divider} />

        <div className={styles.manualGrid}>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>{t("国家 / 地区")}</span>
            <input
              className={styles.input}
              list="country-options"
              value={settings.manualLocation.country}
              onChange={(event) => setManualLocation({ country: event.currentTarget.value })}
              placeholder={t("例如：日本")}
              maxLength={80}
              autoComplete="country-name"
            />
          </label>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>{t("省 / 州 / 地区")}</span>
            <input
              className={styles.input}
              value={settings.manualLocation.region}
              onChange={(event) => setManualLocation({ region: event.currentTarget.value })}
              placeholder={t("例如：东京都")}
              maxLength={80}
              autoComplete="address-level1"
            />
          </label>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>{t("城市（选填）")}</span>
            <input
              className={styles.input}
              value={settings.manualLocation.city}
              onChange={(event) => setManualLocation({ city: event.currentTarget.value })}
              placeholder={t("例如：新宿区")}
              maxLength={80}
              autoComplete="address-level2"
            />
          </label>
          <datalist id="country-options">
            {(language === "en" ? COUNTRY_OPTIONS_EN : COUNTRY_OPTIONS).map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </div>

        <Toggle
          label={t("锁定手动位置")}
          checked={settings.manualLocked}
          onChange={(value) => updateSettings({ manualLocked: value })}
          description={t(
            "开启后始终优先使用上方手动填写的位置（需至少填写国家 / 地区），忽略自动定位结果。",
          )}
        />

        <div className={styles.resolved}>
          <span className={styles.resolvedLabel}>{t("当前生效的位置")}</span>
          <span className={styles.resolvedValue}>{describeResolvedLocation(resolved, language)}</span>
        </div>
        <p className={styles.hint}>{t("位置只精确到城市级别，不会把精确 GPS 坐标发送给 AI。")}</p>
      </section>

      <section className={styles.card} aria-labelledby="settings-context">
        <div className={styles.cardHead}>
          <span className={styles.cardIcon} aria-hidden="true">
            <SlidersIcon width={17} height={17} />
          </span>
          <h2 id="settings-context" className={styles.cardTitle}>
            {t("上下文偏好")}
          </h2>
        </div>

        <div className={styles.styleBlock}>
          <span className={styles.fieldLabel} id="explanation-style-label">
            {t("解释风格")}
          </span>
          <div className={styles.segmented} role="radiogroup" aria-labelledby="explanation-style-label">
            {STYLE_OPTIONS.map((option) => {
              const selected = settings.preferences.explanationStyle === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={cx(styles.segment, selected && styles.segmentActive)}
                  onClick={() => updatePreferences({ explanationStyle: option.value })}
                >
                  <span className={styles.segmentLabel}>{t(option.label)}</span>
                  <span className={styles.segmentHint}>{t(option.hint)}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.toggleList}>
          {PREFERENCE_TOGGLES.map((item) => (
            <Toggle
              key={item.key}
              label={t(item.label)}
              description={t(item.description)}
              compact
              checked={settings.preferences[item.key]}
              onChange={(value) => togglePreference(item.key, value)}
            />
          ))}
        </div>
        <p className={styles.hint}>
          {t("日期、时间与季节来自设备时钟和当前位置；当地活动只会在能可靠判断时提及。")}
        </p>
      </section>

      <section className={styles.card} aria-labelledby="settings-history">
        <div className={styles.cardHead}>
          <span className={styles.cardIcon} aria-hidden="true">
            <HistoryIcon width={17} height={17} />
          </span>
          <h2 id="settings-history" className={styles.cardTitle}>
            {t("历史记录")}
          </h2>
        </div>
        <p className={styles.bodyText}>
          {historyCount > 0
            ? t("当前在本机保存了 {n} 条识别记录（最多保留 30 条）。", { n: historyCount })
            : t("还没有保存的识别记录。")}{" "}
          {t("历史记录与图片只保存在这台设备的浏览器中，不会上传到我们的服务器。")}
        </p>
        {confirmClear ? (
          <div className={styles.confirmBox} role="alertdialog" aria-label={t("确认清除历史记录")}>
            <p className={styles.confirmText}>
              {t("确定要清除全部 {n} 条历史记录吗？此操作无法撤销。", { n: historyCount })}
            </p>
            <div className={styles.confirmActions}>
              <button
                type="button"
                className={styles.dangerButton}
                onClick={() => void handleConfirmClear()}
                disabled={confirmBusy}
              >
                {confirmBusy ? t("正在清除…") : t("确认清除")}
              </button>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setConfirmClear(false)}
                disabled={confirmBusy}
              >
                {t("取消")}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className={styles.ghostDangerButton}
            onClick={() => {
              setHistoryNote(null);
              setConfirmClear(true);
            }}
            disabled={historyCount === 0}
          >
            <TrashIcon width={16} height={16} />
            <span>{t("清除历史记录")}</span>
          </button>
        )}
        {historyNote ? (
          <p className={cx(styles.note, styles[historyNote.tone])} role="status">
            {historyNote.text}
          </p>
        ) : null}
      </section>

      <section className={styles.card} aria-labelledby="settings-about">
        <div className={styles.cardHead}>
          <span className={styles.cardIcon} aria-hidden="true">
            <InfoIcon width={17} height={17} />
          </span>
          <h2 id="settings-about" className={styles.cardTitle}>
            {t("关于与隐私")}
          </h2>
          <span className={styles.version}>v{config.version}</span>
        </div>
        <ul className={styles.aboutList}>
          <li>{t("图片会发送给第三方 AI 服务进行分析，我们的服务器不会保存图片。")}</li>
          <li>{t("不使用账号体系，不收集个人身份信息。")}</li>
          <li>{t("位置只精确到国家 / 城市，不发送精确 GPS 坐标。")}</li>
          <li>{t("你填写的 Gemini API 密钥只保存在本机浏览器，随 AI 请求发送给本站服务端并仅转发给 Gemini，不会被记录或保存。")}</li>
          <li>{t("历史记录与设置只保存在本机浏览器，清除浏览器数据后会丢失。")}</li>
        </ul>
        <p className={styles.disclosure}>{t(config.aiDisclosure)}</p>
        <p className={styles.bodyText}>
          {t("AI 生成的内容可能存在误差。医疗用药、安全标识、法律相关信息请务必以实物说明或专业人士意见为准。")}
        </p>
        <div className={styles.healthRow}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => void handleCheckHealth()}
            disabled={checkingHealth}
          >
            {checkingHealth ? t("正在检查…") : t("检查服务状态")}
          </button>
          {healthNote ? (
            <span
              className={cx(styles.healthText, styles[healthNote.tone])}
              role={healthNote.tone === "error" ? "alert" : "status"}
            >
              {healthNote.text}
            </span>
          ) : null}
        </div>
      </section>

      <footer className={styles.footer}>
        <span>
          {config.appName} · v{config.version}
        </span>
        <span>{t("看见什么，就理解什么。")}</span>
      </footer>
    </div>
  );
}
