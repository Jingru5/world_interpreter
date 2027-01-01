import { useI18n } from "../i18n";
import { formatRelativeTime, sceneEmoji, sceneLabel } from "../lib/format";
import { entryImages, type HistoryEntry } from "../lib/history";
import { ChevronRightIcon } from "./Icons";
import styles from "./HistoryList.module.css";

export interface HistoryListProps {
  entries: HistoryEntry[];
  onSelect: (entry: HistoryEntry) => void;
}

/** Compact list of saved analyses. Thumbnails are tiny local JPEG data URLs. */
export function HistoryList({ entries, onSelect }: HistoryListProps) {
  const { language, t } = useI18n();
  return (
    <ul className={styles.list}>
      {entries.map((entry) => {
        const photoCount = entryImages(entry).length;
        return (
          <li key={entry.id}>
            <button type="button" className={styles.item} onClick={() => onSelect(entry)}>
              <span className={styles.thumb} aria-hidden="true">
                {entry.thumbnailDataUrl ? (
                  <img src={entry.thumbnailDataUrl} alt="" loading="lazy" />
                ) : (
                  <span className={styles.fallback}>{sceneEmoji(entry.scene)}</span>
                )}
              </span>
              <span className={styles.body}>
                <span className={styles.title}>{entry.title}</span>
                <span className={styles.meta}>
                  <span>
                    {sceneEmoji(entry.scene)} {sceneLabel(entry.scene, language)}
                  </span>
                  {photoCount > 1 ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{t("{n} 张", { n: photoCount })}</span>
                    </>
                  ) : null}
                  <span aria-hidden="true">·</span>
                  <span>{formatRelativeTime(entry.createdAt, Date.now(), language)}</span>
                </span>
              </span>
              <ChevronRightIcon width={18} height={18} className={styles.chevron} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
