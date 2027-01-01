import { useI18n } from "../i18n";
import { cx } from "../lib/format";
import { ScanIcon, SlidersIcon } from "./Icons";
import styles from "./TabBar.module.css";

export type TabId = "translate" | "settings";

export interface TabBarProps {
  active: TabId;
  onChange: (tab: TabId) => void;
}

export function TabBar({ active, onChange }: TabBarProps) {
  const { t } = useI18n();
  return (
    <nav className={styles.bar} aria-label={t("主导航")}>
      <div className={styles.inner}>
        <button
          type="button"
          className={cx(styles.tab, active === "translate" && styles.active)}
          aria-current={active === "translate" ? "page" : undefined}
          onClick={() => onChange("translate")}
        >
          <ScanIcon width={22} height={22} />
          <span>{t("翻译")}</span>
        </button>
        <button
          type="button"
          className={cx(styles.tab, active === "settings" && styles.active)}
          aria-current={active === "settings" ? "page" : undefined}
          onClick={() => onChange("settings")}
        >
          <SlidersIcon width={22} height={22} />
          <span>{t("设置")}</span>
        </button>
      </div>
    </nav>
  );
}
