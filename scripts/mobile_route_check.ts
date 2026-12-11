#!/usr/bin/env bun
/** Run the private cockpit route inventory at a compact browser viewport. */

import fs from "node:fs";
import path from "node:path";

import { type OwnerSession, SESSION_COOKIE, type Getter, login, ownerGetter } from "./iroha_auth.ts";

export const ROOT = path.resolve(import.meta.dir, "..");
export const MOBILE_VIEWPORTS: Array<[number, number]> = [
  [320, 844],
  [375, 844],
  [390, 844],
  [414, 896],
];
export const THEMES = ["grapher"];
export const MODES = ["light", "dark"];
export const MOTION_MODES = ["normal", "reduced"];

export const FOCUS_CONTRAST_EXPRESSION = String.raw`(()=>{const probe=document.createElement('span');probe.style.cssText='position:fixed;visibility:hidden';document.body.append(probe);const resolve=token=>{probe.style.color=\`var(\${token})\`;return getComputedStyle(probe).color;};const rgb=value=>(value.match(/[\d.]+/g)??[]).slice(0,3).map(Number);const luminance=value=>{const [r,g,b]=rgb(value).map(channel=>{const scaled=channel/255;return scaled<=0.04045?scaled/12.92:((scaled+0.055)/1.055)**2.4;});return 0.2126*r+0.7152*g+0.0722*b;};const focus=luminance(resolve('--color-focus'));const ratios=['--bg','--surface','--surface-2'].map(token=>{const background=luminance(resolve(token));return (Math.max(focus,background)+0.05)/(Math.min(focus,background)+0.05);});probe.remove();return Math.min(...ratios);})()`;

function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export const STATIC_ROUTES: Array<[string, string]> = [
  ["/", "/"],
  [`/?date=${todayIso()}`, "/"],
  ["/overview", "/overview"],
  ["/motion", "/motion"],
  ["/night", "/night"],
  ["/library", "/library"],
  ["/expenses?month=2026-08", "/expenses"],
  ["/patterns?month=2026-08", "/patterns"],
  ["/reports?month=2026-08", "/reports"],
  ["/admin", "/admin"],
  ["/manual", "/manual"],
  ["/to-go", "/to-go"],
  ["/activities", "/motion"],
  ["/daily", "/patterns"],
  ["/dashboard", "/overview"],
  ["/media", "/library"],
  ["/sleep", "/night"],
];

/** Canonical and compatibility routes in deterministic order. */
export function routeInventory(activityId: string, sleepId: string, mediaId: string): Array<[string, string]> {
  const dynamic: Array<[string, string]> = [
    [`/motion/${activityId}`, `/motion/${activityId}`],
    [`/night/${sleepId}`, `/night/${sleepId}`],
    [`/library/${mediaId}`, `/library/${mediaId}`],
    [`/activities/${activityId}`, `/motion/${activityId}`],
    [`/sleep/${sleepId}`, `/night/${sleepId}`],
    [`/media/${mediaId}`, `/library/${mediaId}`],
  ];
  return [...STATIC_ROUTES, ...dynamic];
}

export async function firstId(get: Getter, apiBase: string, apiPath: string, label: string): Promise<string> {
  const payload = (await (await get(`${apiBase.replace(/\/$/, "")}${apiPath}`, 15_000)).json()) as {
    items?: Array<{ id?: string }>;
  };
  const items = payload.items ?? [];
  if (items.length === 0 || !items[0].id) {
    throw new Error(`cannot audit ${label} detail route: API returned no records`);
  }
  return String(items[0].id);
}

export interface BrowserResult {
  stdout: string;
  stderr: string;
}

function runBrowser(cmd: string[]): BrowserResult {
  const result = Bun.spawnSync(cmd, { cwd: ROOT, stdout: "pipe", stderr: "pipe" });
  const stdout = result.stdout.toString();
  const stderr = result.stderr.toString();
  if (result.exitCode !== 0) {
    throw new Error(`agent-browser failed (exit ${result.exitCode}): ${stderr.trim() || stdout.trim()}`);
  }
  return { stdout, stderr };
}

export function browserCommand(session: string, args: string[]): BrowserResult {
  return runBrowser(["agent-browser", "--session", session, ...args]);
}

export function launchBrowser(session: string, reducedMotion: boolean, args: string[]): BrowserResult {
  const command = ["agent-browser", "--session", session];
  if (reducedMotion) {
    command.push("--args", "--force-prefers-reduced-motion");
  }
  return runBrowser([...command, ...args]);
}

export function evalJson(session: string, expression: string): Record<string, unknown> {
  const raw = browserCommand(session, ["eval", `JSON.stringify(${expression})`]).stdout.trim();
  const value = JSON.parse(raw) as unknown;
  return (typeof value === "string" ? JSON.parse(value) : value) as Record<string, unknown>;
}

export function parseValues(env: Record<string, string | undefined>, name: string, fallback: string[]): string[] {
  const raw = env[name];
  if (!raw) {
    return fallback;
  }
  const values = raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (values.length === 0) {
    throw new Error(`${name} must contain at least one value`);
  }
  return values;
}

export function parseViewports(env: Record<string, string | undefined> = process.env): Array<[number, number]> {
  const raw = env.VIEWPORTS;
  if (!raw) {
    return MOBILE_VIEWPORTS;
  }
  const viewports: Array<[number, number]> = [];
  for (const value of raw.split(",")) {
    const parts = value.trim().toLowerCase().split("x");
    if (parts.length !== 2 || !parts.every((part) => /^\d+$/.test(part))) {
      throw new Error(`VIEWPORTS must use WIDTHxHEIGHT values: ${value}`);
    }
    const [width, height] = parts.map((part) => Number.parseInt(part, 10)) as [number, number];
    if (width <= 0 || height <= 0) {
      throw new Error(`VIEWPORTS must use positive dimensions: ${value}`);
    }
    viewports.push([width, height]);
  }
  if (viewports.length === 0) {
    throw new Error("VIEWPORTS must contain at least one value");
  }
  return viewports;
}

/** The URL contract after the route's canonicalization rules run. */
export function expectedRouteUrl(route: string, expectedPath: string): string {
  const year = new Date().getFullYear();
  if ((expectedPath === "/motion" || expectedPath === "/night") && !route.includes("?")) {
    return `${expectedPath}?date=${year}`;
  }
  const routePath = route.split("?")[0];
  if (["/expenses", "/patterns", "/reports"].includes(routePath)) {
    return route.includes("?") ? `${expectedPath}?${route.split("?")[1]}` : expectedPath;
  }
  return expectedPath;
}

/** Redact record identifiers before persisting an audit report. */
export function reportRoute(route: string): string {
  const [head, ...query] = route.split("?");
  const parts = head.replace(/^\/|\/$/g, "").split("/");
  const redactable = ["activities", "library", "media", "motion", "night", "sleep"];
  const redacted = parts.length === 2 && redactable.includes(parts[0]) ? `/${parts[0]}/:id` : head;
  return query.length > 0 ? `${redacted}?${query.join("?")}` : redacted;
}

/** Deterministic accessibility-contract failures for a route state. */
export function accessibilityFailures(
  state: Record<string, unknown>,
  viewport: [number, number],
): string[] {
  const failures: string[] = [];
  const skipLink = state.skipLink as { exists: boolean; targetExists: boolean };
  if (!skipLink.exists || !skipLink.targetExists) {
    failures.push("missing or invalid skip link");
  }
  if (state.mainCount !== 1) {
    failures.push("expected exactly one main landmark");
  }
  if (state.footerInMain) {
    failures.push("theme footer is inside the main landmark");
  }
  const headings = state.headingSummary as { h1Count: number; firstHeading: string | null };
  if (headings.h1Count !== 1 || headings.firstHeading !== "H1") {
    failures.push("H1 is not the single first exposed heading");
  }
  if (viewport[0] <= 640 && state.focusOrderMismatch) {
    failures.push("compact focus order differs from visual order");
  }
  if (state.smallTargetCount) {
    failures.push(`${state.smallTargetCount} standalone controls are smaller than 24x24px`);
  }
  const contrast = state.focusContrast as number;
  if (contrast < 3) {
    failures.push(`focus indicator contrast is below 3:1: ${contrast.toFixed(2)}:1`);
  }
  if (state.mouseOnlyRows) {
    failures.push(`mouse-only clickable table rows: ${state.mouseOnlyRows}`);
  }
  if (state.periodDrillLabelFailures) {
    failures.push(
      `period controls missing period/evidence labels: ${state.periodDrillLabelFailures}`,
    );
  }
  return failures;
}

const STATE_EXPRESSION = String.raw`{url:location.pathname+location.search,language:document.documentElement.dataset.language,theme:document.documentElement.dataset.theme,width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+1||document.body.scrollWidth>document.body.clientWidth+1,navigation:(()=>{const nav=document.querySelector('.main-nav');if(!nav)return null;const rect=nav.getBoundingClientRect();const items=[...nav.children];return {overflow:nav.scrollWidth>nav.clientWidth+1,clipped:items.some(el=>{const box=el.getBoundingClientRect();return box.left<rect.left-1||box.right>rect.right+1}),count:items.length};})(),headingSummary:(()=>{const headings=[...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(h=>{const s=getComputedStyle(h);return !h.closest('dialog:not([open]),[hidden],[aria-hidden="true"],[inert]')&&s.display!=='none'&&s.visibility!=='hidden';});return {h1Count:headings.filter(h=>h.tagName==='H1').length,firstHeading:headings[0]?.tagName??null};})(),skipLink:(()=>{const link=document.querySelector('a.skip-link[href^="#"]');const target=link&&document.querySelector(link.getAttribute('href'));return {exists:Boolean(link),targetExists:Boolean(target)};})(),mainCount:document.querySelectorAll('main').length,footerInMain:Boolean(document.querySelector('main :is(.atlas-footer,.grapher-footer,.field-journal-footer,.bloom-footer,.mix-footer,.vault-footer,.footer)')),focusOrderMismatch:(()=>{const items=[...document.querySelectorAll('.appbar a[href],.appbar button:not([disabled]),.appbar summary,.appbar select')].filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden'&&(!el.closest('details:not([open])')||el.matches('summary'))).map((el,index)=>{const box=el.getBoundingClientRect();return {index,top:box.top,left:box.left};});const visual=[...items].sort((a,b)=>Math.abs(a.top-b.top)>8?a.top-b.top:a.left-b.left);return visual.some((item,index)=>item.index!==items[index].index);})(),smallTargetCount:[...document.querySelectorAll('a[href],button,summary,input:not([type=hidden]),select,textarea')].filter(el=>{if(!el.getClientRects().length||getComputedStyle(el).visibility==='hidden')return false;if(el.closest('details:not([open])')&&!el.matches('summary'))return false;if(el.matches('a')&&el.closest('p')&&getComputedStyle(el).display==='inline')return false;const box=el.getBoundingClientRect();return box.width<24||box.height<24;}).length,focusContrast:__FOCUS__,mouseOnlyRows:[...document.querySelectorAll('tbody tr')].filter(row=>getComputedStyle(row).cursor==='pointer'&&!row.querySelector('a[href],button,input,select,textarea,summary')&&!row.matches('[tabindex]:not([tabindex="-1"])[role="link"],[tabindex]:not([tabindex="-1"])[role="button"]')).length,periodDrillLabelFailures:[...document.querySelectorAll('[data-period-drill]')].filter(el=>{const name=el.getAttribute('aria-label')??'';const period=el.textContent.trim();const row=el.closest('tr');const table=el.closest('table');const headers=[...(table?.querySelectorAll('thead th')??[])];const stepsIndex=headers.findIndex(header=>header.textContent.trim().startsWith('Steps'));const cell=row?.querySelector('[data-period-evidence]')??(stepsIndex<0?null:row?.children[stepsIndex]);const value=cell?.textContent.trim()??'';const evidence=value==='—'?'no steps recorded':\`\${value} steps\`;return !period||!value||!name.includes(period)||!name.includes(evidence);}).length,pending:document.querySelectorAll('[aria-busy="true"],.skeleton').length,unnamed:[...document.querySelectorAll('a,button,input,select,textarea,summary')].filter(el=>!el.getAttribute('aria-label')&&!el.getAttribute('title')&&!el.textContent.trim()&&!(el.labels&&el.labels.length)).length,charts:[...document.querySelectorAll('canvas')].filter(canvas=>!canvas.closest('[role=img],[aria-label]')).length,maps:[...document.querySelectorAll('.map')].filter(map=>!map.closest('.map-shell')||!map.closest('.map-shell').querySelector('details')).length,calendars:[...document.querySelectorAll('.pk-grid,.month-grid')].filter(grid=>grid.getAttribute('role')!=='grid'||!grid.querySelector('[role=gridcell]')).length,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches}`;

function assertRoute(
  session: string,
  baseUrl: string,
  route: string,
  expectedPath: string,
  theme: string,
  mode: string,
  motion: string,
  viewport: [number, number],
): Record<string, unknown> {
  browserCommand(session, ["errors", "--clear"]);
  browserCommand(session, ["open", `${baseUrl.replace(/\/$/, "")}${route}`]);
  browserCommand(session, ["wait", "1000"]);
  const state = evalJson(session, STATE_EXPRESSION.replace("__FOCUS__", FOCUS_CONTRAST_EXPRESSION));
  const expectedUrl = expectedRouteUrl(route, expectedPath);
  if (state.url !== expectedUrl) {
    throw new Error(`route redirect mismatch for ${route}: ${state.url} != ${expectedUrl}`);
  }
  if (state.language !== theme || state.theme !== mode) {
    throw new Error(`theme state mismatch for ${route}: ${JSON.stringify(state)}`);
  }
  if (state.width !== viewport[0] || state.height !== viewport[1]) {
    throw new Error(`viewport mismatch for ${route}: ${JSON.stringify(state)}`);
  }
  if (state.overflow) {
    throw new Error(`horizontal overflow for ${theme}/${mode}/${motion}/${route}: ${JSON.stringify(state)}`);
  }
  const navigation = state.navigation as { overflow: boolean; clipped: boolean; count: number } | null;
  if (
    viewport[0] <= 640 &&
    (!navigation || navigation.overflow || navigation.clipped || navigation.count !== 5)
  ) {
    throw new Error(`mobile navigation does not fit for ${route}: ${JSON.stringify(state)}`);
  }
  const failures = accessibilityFailures(state, viewport);
  if (failures.length > 0) {
    throw new Error(`accessibility contract failed for ${route}: ${failures}; ${JSON.stringify(state)}`);
  }
  for (const [key, message] of [
    ["pending", "route still has loading UI for"],
    ["unnamed", "route has unnamed interactive controls for"],
    ["charts", "chart has no accessible label for"],
    ["maps", "map has no keyboard data alternative for"],
    ["calendars", "calendar semantics incomplete for"],
  ] as const) {
    if (state[key]) {
      throw new Error(`${message} ${route}: ${JSON.stringify(state)}`);
    }
  }
  if (state.reduced !== (motion === "reduced")) {
    throw new Error(`reduced-motion emulation mismatch for ${route}: ${JSON.stringify(state)}`);
  }
  const errors = browserCommand(session, ["errors"]).stdout.trim();
  if (errors && !errors.includes("No page errors")) {
    throw new Error(`browser errors for ${route}: ${errors}`);
  }
  return { ...state, url: reportRoute(String(state.url)) };
}

interface Setup {
  session: OwnerSession;
  baseUrl: string;
  apiBase: string;
  get: Getter;
}

/** Log in, resolve one record id per detail route, and audit the whole matrix. */
export async function audit(setup: Setup, env: Record<string, string | undefined> = process.env): Promise<number> {
  const themes = parseValues(env, "THEMES", THEMES);
  const modes = parseValues(env, "MODES", MODES);
  const motions = parseValues(env, "MOTION", MOTION_MODES);
  const viewports = parseViewports(env);
  const activityId = await firstId(setup.get, setup.apiBase, "/api/v1/activities?limit=1", "activity");
  const sleepId = await firstId(setup.get, setup.apiBase, "/api/v1/sleep?limit=1", "sleep");
  const mediaId = await firstId(setup.get, setup.apiBase, "/api/v1/media?limit=1", "library");
  const routes = routeInventory(activityId, sleepId, mediaId);
  const report: Array<Record<string, unknown>> = [];
  for (const motion of motions) {
    const session = `iroha-mobile-${process.pid}-${motion}`;
    try {
      launchBrowser(session, motion === "reduced", ["open", "about:blank"]);
      browserCommand(session, [
        "cookies", "set", SESSION_COOKIE, setup.session.token,
        "--url", setup.baseUrl, "--httpOnly", "--secure", "--sameSite", "Lax",
      ]);
      browserCommand(session, ["open", setup.baseUrl]);
      for (const viewport of viewports) {
        browserCommand(session, ["set", "viewport", String(viewport[0]), String(viewport[1])]);
        for (const theme of themes) {
          browserCommand(session, ["storage", "local", "set", "iroha-design-language", theme]);
          for (const mode of modes) {
            browserCommand(session, ["storage", "local", "set", "iroha-theme", mode]);
            browserCommand(session, ["set", "media", mode]);
            for (const [route, expectedPath] of routes) {
              report.push({
                theme,
                mode,
                motion,
                viewport,
                route: reportRoute(route),
                state: assertRoute(session, setup.baseUrl, route, expectedPath, theme, mode, motion, viewport),
              });
              console.log(`checked ${viewport[0]}x${viewport[1]}/${theme}/${mode}/${motion}${route}`);
            }
          }
        }
      }
    } finally {
      browserCommand(session, ["close"]);
    }
  }

  const output = path.resolve(ROOT, env.OUT ?? "dist/mobile-route-audit.json");
  fs.mkdirSync(path.dirname(output), { recursive: true });
  await Bun.write(output, `${JSON.stringify({ viewports, checks: report }, null, 2)}\n`);
  console.log(`mobile route audit passed: ${report.length} checks; report=${output}`);
  return 0;
}

export async function main(env: Record<string, string | undefined> = process.env): Promise<number> {
  if (!Bun.which("agent-browser", { PATH: env.PATH ?? "" })) {
    throw new Error("agent-browser is required; run make web-visual-install first");
  }
  const baseUrl = env.BASE ?? "http://127.0.0.1:4173";
  const apiBase = env.API_BASE ?? baseUrl;
  const session = await login(apiBase, { allowSetup: env.IROHA_ALLOW_OWNER_SETUP === "1" });
  return audit({ session, baseUrl, apiBase, get: ownerGetter(session) }, env);
}

if (import.meta.main) {
  try {
    process.exit(await main());
  } catch (error) {
    console.error(`mobile-route-check: ${(error as Error).message}`);
    process.exit(1);
  }
}
