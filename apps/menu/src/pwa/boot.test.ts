// The service worker update reaches the menu (#167): sw-client `onUpdated` → `appUpdated` → `onAppUpdated`
// listeners (the week provider refetches its week there).
import { afterEach, describe, expect, it, vi } from "vitest";

const swClient = vi.hoisted(() => ({ registerServiceWorker: vi.fn(), reloadOnStaleChunk: vi.fn() }));
vi.mock("@cma/config/sw-client", () => swClient);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.clearAllMocks();
});

describe("app update signal", () => {
  it("calls every listener once per update until it unsubscribes", async () => {
    const { appUpdated, onAppUpdated } = await import("./state.ts");
    const listener = vi.fn();
    const off = onAppUpdated(listener);
    appUpdated();
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    appUpdated();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("is raised when a new service worker version takes over (production boot wiring)", async () => {
    vi.stubEnv("PROD", true);
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("document", { readyState: "complete" });
    const { onAppUpdated } = await import("./state.ts");
    await import("./boot.ts");

    expect(swClient.registerServiceWorker).toHaveBeenCalledTimes(1);
    const [options] = swClient.registerServiceWorker.mock.calls[0] as [{ onUpdated?: () => void }];
    const listener = vi.fn();
    onAppUpdated(listener);
    options.onUpdated?.();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
