import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => {
  cleanup();
  try {
    window.localStorage.clear();
    window.sessionStorage.clear();
  } catch {
    // ignore
  }
});

if (typeof Element !== "undefined" && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => undefined;
} else if (typeof Element !== "undefined") {
  // jsdom does not implement scrollIntoView; make it a harmless no-op for tests.
  Element.prototype.scrollIntoView = () => undefined;
}

// jsdom 31 ships `URL.createObjectURL`, but Vitest cannot read jsdom Blob bytes from it.
// Always replace both with deterministic stubs so previews get a stable blob URL.
Object.defineProperty(URL, "createObjectURL", {
  configurable: true,
  writable: true,
  value: () => "blob:test-object-url",
});
Object.defineProperty(URL, "revokeObjectURL", {
  configurable: true,
  writable: true,
  value: () => undefined,
});

if (typeof globalThis.structuredClone !== "function") {
  globalThis.structuredClone = ((value: unknown) => JSON.parse(JSON.stringify(value))) as typeof structuredClone;
}
