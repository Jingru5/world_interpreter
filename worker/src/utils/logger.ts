export interface Logger {
  info(event: Record<string, unknown>): void;
  warn(event: Record<string, unknown>): void;
  error(event: Record<string, unknown>): void;
}

function write(level: "info" | "warn" | "error", event: Record<string, unknown>): void {
  const line = JSON.stringify({ level, time: new Date().toISOString(), ...event });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

/** Structured single-line logs. Callers must never pass image data or user content. */
export const consoleLogger: Logger = {
  info: (event) => write("info", event),
  warn: (event) => write("warn", event),
  error: (event) => write("error", event),
};

export const silentLogger: Logger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};
