/** Browser matrix for the seeded release candidate (agent-browser driven). */

import { type OwnerSession, SESSION_COOKIE } from "../iroha_auth.ts";
import { FOCUS_CONTRAST_EXPRESSION } from "../mobile_route_check.ts";
import { MODES, ROOT, ROUTE_SETTLE_POLL_MS, ROUTE_SETTLE_TIMEOUT_S, ROUTES, THEMES } from "./config.ts";

export interface BrowserResult {
  stdout: string;
  stderr: string;
}

export function browserCommand(session: string, args: string[]): BrowserResult {
  const result = Bun.spawnSync(["agent-browser", "--session", session, ...args], {
    cwd: ROOT,
    stdout: "pipe",
    stderr: "pipe",
  });
  const stdout = result.stdout.toString();
  const stderr = result.stderr.toString();
  if (result.exitCode !== 0) {
    throw new Error(`agent-browser ${args[0]} failed (exit ${result.exitCode}): ${stderr.trim() || stdout.trim()}`);
  }
  return { stdout, stderr };
}

function evalJson(session: string, expression: string): unknown {
  const raw = browserCommand(session, ["eval", `JSON.stringify(${expression})`]).stdout.trim();
  const value = JSON.parse(raw) as unknown;
  return typeof value === "string" ? JSON.parse(value) : value;
}

/** Every panel must expose exact rows behind its chart, not only the visual. */
export function assertTableParity(session: string, theme: string, mode: string, route: string): void {
  browserCommand(session, [
    "eval",
    "[...document.querySelectorAll('.metric-panel')].forEach(p=>" +
      "[...p.querySelectorAll('button')].find(b=>b.textContent.trim()==='Table')?.click())",
  ]);
  browserCommand(session, ["wait", "400"]);
  const rows = evalJson(
    session,
    "[...document.querySelectorAll('.metric-panel')].map(p=>p.querySelectorAll('table tbody tr').length)",
  ) as number[];
  if (rows.length === 0 || rows.some((count) => count < 1)) {
    throw new Error(`table parity missing for ${theme}/${mode}/${route}: ${JSON.stringify(rows)}`);
  }
}

export const SETTLE_EXPRESSION = String.raw`{language:document.documentElement.dataset.language,theme:document.documentElement.dataset.theme,charts:document.querySelectorAll('canvas').length,url:location.pathname+location.search,text:document.body.innerText,panels:document.querySelectorAll('.metric-panel').length,metadata:document.querySelectorAll('.metric-panel .metric-metadata').length,csv:[...document.querySelectorAll('.metric-panel')].filter(p=>[...p.querySelectorAll('button')].some(b=>b.textContent.trim()==='CSV'&&!b.disabled)).length,overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth,alerts:document.querySelectorAll('[role=alert]').length,focusContrast:__FOCUS__}`;

export interface RouteState {
  language: string;
  theme: string;
  charts: number;
  url: string;
  text: string;
  panels: number;
  metadata: number;
  csv: number;
  overflow: boolean;
  alerts: number;
  focusContrast: number;
}

/**
 * Read a route's rendered state once its fixture data has arrived. Returns the
 * last observed state on timeout rather than raising, so the caller's
 * assertions still report which expectation failed.
 */
export function settledRouteState(
  session: string,
  expectedText: string,
  now: () => number = () => performance.now(),
  sleep: (ms: number) => void = (ms) => Bun.sleepSync(ms),
): RouteState {
  const deadline = now() + ROUTE_SETTLE_TIMEOUT_S * 1000;
  for (;;) {
    browserCommand(session, ["wait", String(ROUTE_SETTLE_POLL_MS)]);
    const state = evalJson(
      session,
      SETTLE_EXPRESSION.replace("__FOCUS__", FOCUS_CONTRAST_EXPRESSION),
    ) as RouteState;
    if (state.text.includes(expectedText) || now() >= deadline) {
      return state;
    }
    sleep(ROUTE_SETTLE_POLL_MS);
  }
}

export function setSessionCookie(session: string, baseUrl: string, owner: OwnerSession): void {
  browserCommand(session, [
    "cookies", "set", SESSION_COOKIE, owner.token,
    "--url", baseUrl, "--httpOnly", "--secure", "--sameSite", "Lax",
  ]);
}

export function browserMatrix(baseUrl: string, session: string, owner: OwnerSession): void {
  setSessionCookie(session, baseUrl, owner);
  browserCommand(session, ["open", baseUrl]);
  for (const theme of THEMES) {
    for (const mode of MODES) {
      browserCommand(session, ["storage", "local", "set", "iroha-design-language", theme]);
      browserCommand(session, ["storage", "local", "set", "iroha-theme", mode]);
      for (const [route, minimumCharts, expectedText, minimumPanels] of ROUTES) {
        browserCommand(session, ["open", `${baseUrl}/${route}`]);
        const state = settledRouteState(session, expectedText);
        if (state.language !== theme || state.theme !== mode) {
          throw new Error(`visual mode mismatch for ${theme}/${mode}/${route}: ${JSON.stringify(state)}`);
        }
        if (state.url !== `/${route}`) {
          throw new Error(`route state mismatch for ${theme}/${mode}/${route}: ${state.url}`);
        }
        if (state.charts < minimumCharts) {
          throw new Error(`missing charts for ${theme}/${mode}/${route}: ${state.charts}`);
        }
        if (!state.text.includes(expectedText)) {
          throw new Error(`fixture text missing for ${theme}/${mode}/${route}: ${expectedText}`);
        }
        if (state.overflow || state.alerts > 0) {
          throw new Error(`runtime failure for ${theme}/${mode}/${route}: ${JSON.stringify(state)}`);
        }
        if (state.focusContrast < 3) {
          throw new Error(`focus contrast below 3:1 for ${theme}/${mode}/${route}: ${JSON.stringify(state)}`);
        }
        if (state.panels < minimumPanels) {
          throw new Error(`missing metric panels for ${theme}/${mode}/${route}: ${state.panels}`);
        }
        if (state.metadata !== state.panels || state.csv !== state.panels) {
          throw new Error(`panel provenance/export incomplete for ${theme}/${mode}/${route}: ${JSON.stringify(state)}`);
        }
        assertTableParity(session, theme, mode, route);
        const errors = browserCommand(session, ["errors"]).stdout.trim();
        if (errors && !errors.includes("No page errors")) {
          throw new Error(`browser errors for ${theme}/${mode}/${route}: ${errors}`);
        }
        console.log(`checked ${theme}/${mode}/${route}`);
      }
    }
  }
}
