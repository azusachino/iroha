import { afterEach, describe, expect, it, vi } from "vitest";
import { retryThenFocusSection } from "./retry-focus";

// The helper talks to the document global and to plain element methods,
// so these tests stub the document and hand it fake panels; no DOM
// environment is needed and the focus decision itself is what is pinned.
const BODY = { id: "body" } as unknown as HTMLElement;

function stubDocument(activeElement: unknown): void {
  vi.stubGlobal("document", { activeElement, body: BODY });
}

function fakePanel(
  connected: boolean,
  region: Record<string, unknown> | null,
): HTMLElement {
  const calls: string[] = [];
  const panel = {
    isConnected: connected,
    querySelector: (selector: string) => {
      calls.push(selector);
      return region;
    },
  } as unknown as HTMLElement;
  (panel as unknown as { calls: string[] }).calls = calls;
  return panel;
}

function fakeRegion() {
  const focusArgs: unknown[] = [];
  return {
    focus: (args: unknown) => focusArgs.push(args),
    focusArgs,
    tabIndex: 0,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("retryThenFocusSection", () => {
  it("moves focus into the panel's section after a retry left it on the body", async () => {
    const region = fakeRegion();
    const panel = fakePanel(true, region as unknown as Record<string, unknown>);
    stubDocument(BODY);

    await retryThenFocusSection(() => {}, panel);

    expect(panel.querySelector("section")).toBe(region);
    expect(region.tabIndex).toBe(-1);
    expect(region.focusArgs).toEqual([{ preventScroll: true }]);
  });

  it("also moves focus in when it was left on the focusable panel itself", async () => {
    const region = fakeRegion();
    const panel = fakePanel(true, region as unknown as Record<string, unknown>);
    stubDocument(panel);

    await retryThenFocusSection(() => {}, panel);

    expect(region.focusArgs).toEqual([{ preventScroll: true }]);
  });

  it("never steals focus the user moved to another control", async () => {
    const region = fakeRegion();
    const panel = fakePanel(true, region as unknown as Record<string, unknown>);
    const elsewhere = { id: "retry-button" } as unknown as HTMLElement;
    stubDocument(elsewhere);

    await retryThenFocusSection(() => {}, panel);

    expect(region.focusArgs).toEqual([]);
    expect(region.tabIndex).toBe(0);
  });

  it("ignores a detached panel", async () => {
    const region = fakeRegion();
    const panel = fakePanel(false, region as unknown as Record<string, unknown>);
    stubDocument(BODY);

    await retryThenFocusSection(() => {}, panel);

    expect(region.focusArgs).toEqual([]);
  });

  it("leaves a panel without a section alone", async () => {
    const panel = fakePanel(true, null);
    stubDocument(BODY);

    await expect(retryThenFocusSection(() => {}, panel)).resolves.toBeUndefined();
  });

  it("awaits the retry before deciding where focus is", async () => {
    const region = fakeRegion();
    const panel = fakePanel(true, region as unknown as Record<string, unknown>);
    stubDocument(BODY);
    let settled = false;

    const pending = retryThenFocusSection(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      settled = true;
    }, panel);
    expect(settled).toBe(false);

    await pending;
    expect(settled).toBe(true);
    expect(region.focusArgs).toEqual([{ preventScroll: true }]);
  });
});
