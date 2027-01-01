import { DEFAULT_PUBLIC_CONFIG, type PublicConfig } from "@look-understand/shared";
import { useEffect, useState } from "react";
import { fetchPublicConfig } from "../lib/api";

/**
 * Loads public configuration from GET /api/config.
 * Falls back silently to local defaults so the app works offline or before the worker is deployed.
 */
export function useAppConfig(): PublicConfig {
  const [config, setConfig] = useState<PublicConfig>(DEFAULT_PUBLIC_CONFIG);

  useEffect(() => {
    let active = true;
    void fetchPublicConfig()
      .then((remote) => {
        if (active) setConfig(remote);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  return config;
}
