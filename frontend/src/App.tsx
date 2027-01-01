import { useCallback, useState } from "react";
import { I18nProvider } from "./i18n";
import { ResultView } from "./components/ResultView";
import { SettingsPage } from "./components/SettingsPage";
import { TabBar, type TabId } from "./components/TabBar";
import { TranslatePage } from "./components/TranslatePage";
import { useAppConfig } from "./hooks/useAppConfig";
import { useGrantedLocationRefresh } from "./hooks/useGrantedLocationRefresh";
import { useHistory } from "./hooks/useHistory";
import { useSettings } from "./hooks/useSettings";
import { buildUserContext } from "./lib/context";
import type { HistoryEntry } from "./lib/history";
import styles from "./App.module.css";

export function App() {
  const config = useAppConfig();
  const { settings, updateSettings, updatePreferences, setManualLocation } = useSettings();
  const { entries, addEntry, clearAll } = useHistory();
  const [tab, setTab] = useState<TabId>("translate");
  const [activeEntry, setActiveEntry] = useState<HistoryEntry | null>(null);

  useGrantedLocationRefresh(settings, updateSettings);

  const getContext = useCallback(() => buildUserContext({ settings }), [settings]);

  const handleAnalyzed = useCallback(
    (entry: HistoryEntry) => {
      addEntry(entry);
      setActiveEntry(entry);
    },
    [addEntry],
  );

  const openSettings = useCallback(() => {
    setActiveEntry(null);
    setTab("settings");
  }, []);

  return (
    <I18nProvider language={settings.targetLanguage}>
      <div className={styles.app}>
        <div className={styles.shell}>
          {tab === "translate" ? (
            <TranslatePage
              config={config}
              apiKey={settings.apiKey}
              getContext={getContext}
              history={entries}
              onSelectEntry={setActiveEntry}
              onAnalyzed={handleAnalyzed}
              onOpenSettings={openSettings}
              targetLanguage={settings.targetLanguage}
              onLanguageChange={(code) => updateSettings({ targetLanguage: code })}
            />
          ) : (
            <SettingsPage
              config={config}
              settings={settings}
              updateSettings={updateSettings}
              updatePreferences={updatePreferences}
              setManualLocation={setManualLocation}
              historyCount={entries.length}
              onClearHistory={clearAll}
            />
          )}
        </div>

        <TabBar active={tab} onChange={setTab} />

        {activeEntry ? (
          <ResultView
            key={activeEntry.id}
            entry={activeEntry}
            config={config}
            apiKey={settings.apiKey}
            fontSize={settings.responseFontSize}
            getContext={getContext}
            onClose={() => setActiveEntry(null)}
            onOpenSettings={openSettings}
          />
        ) : null}
      </div>
    </I18nProvider>
  );
}
