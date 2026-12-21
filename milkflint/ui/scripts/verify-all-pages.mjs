#!/usr/bin/env node
/**
 * Crawl every MilkFlint sidebar route against the mock ubus and verify:
 * 1. Monokai milk dark defaults cleanly on initial load.
 * 2. Every route renders without errors or Zod/RPC failures at 1440x900 AND 4K (3840x2160).
 * 3. Zero horizontal overflow and proper 4K rem + container scaling on 3840x2160.
 */
import { chromium } from 'playwright';

const BASE = process.env.MILKFLINT_UI ?? 'http://127.0.0.1:5288/milkflint/';
const featureIds = [
  'dashboard',
  'internet',
  'dns',
  'mode',
  'wifi',
  'wifi-guest',
  'wifi-roaming',
  'wifi-health',
  'mesh',
  'wifi-scan',
  'radar-scan',
  'clients',
  'device-control',
  'lan',
  'ipv6',
  'network-devices',
  'static-routes',
  'mwan3',
  'remote-access',
  'vpn-client',
  'burrow-vpn',
  'notifications',
  'network-quality',
  'network-diagnostics',
  'test-bench',
  'data-statistics',
  'sqm',
  'tuning',
  'wifi-driver',
  'firewall',
  'port-forwards',
  'dynamic-dns',
  'content-filtering',
  'adguardhome',
  'banip',
  'upnp',
  'system-overview',
  'startup',
  'admin-password',
  'https',
  'upgrade',
  'time',
  'lcd-setup',
  'schedules',
  'logs',
  'backup-reset',
  'themes',
];

const failHints = [
  "Couldn't load",
  'couldn’t load',
  'Couldn’t load',
  'Expected ',
  'received undefined',
  'ZodError',
  'Something went wrong',
  'Failed to fetch',
  'Access denied',
];

async function login(page) {
  // The production loader fetches the manifest after DOMContentLoaded.
  // Wait for the form and the signed-in navigation on each fresh browser context.
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('input[type="password"]').fill('sim', { timeout: 15_000 });
  await page
    .getByRole('button', { name: /log in|sign in|continue/i })
    .first()
    .click();
  await page.locator('nav[aria-label]').first().waitFor({ state: 'attached', timeout: 15_000 });
}

async function checkPage(page, id, require4k = false) {
  const hash = id === 'dashboard' ? '#/' : `#/${id}`;
  await page.goto(`${BASE}${hash}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  const metrics = await page.evaluate(() => {
    const body = (document.querySelector('main, [role="main"], body')?.innerText ?? '').slice(0, 4000);
    const svg = document.querySelector('aside svg, a[href*="dashboard"] svg, header svg');
    const logoHasFour = svg
      ? [...svg.querySelectorAll('path')].some((p) => (p.getAttribute('d') || '').includes('40.5 12.5'))
      : false;
    const scrollW = document.documentElement.scrollWidth;
    const innerW = window.innerWidth;
    const rootFontPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const mainEl = document.querySelector('main');
    const mainWidthPx = mainEl ? mainEl.getBoundingClientRect().width : 0;
    const theme = document.documentElement.getAttribute('data-theme');
    const darkmode = document.documentElement.getAttribute('data-darkmode');
    const signedIn = document.querySelector('nav[aria-label]') !== null;
    return { body, signedIn, logoHasFour, scrollW, innerW, rootFontPx, mainWidthPx, theme, darkmode };
  });
  const hits = failHints.filter((h) => metrics.body.includes(h));
  const overflow = metrics.scrollW > metrics.innerW + 1;
  const scaleBad = require4k && (metrics.rootFontPx < 18 || metrics.mainWidthPx <= 1536);
  const ok = metrics.signedIn && hits.length === 0 && !overflow && !scaleBad;
  return {
    id,
    ok,
    hits,
    signedIn: metrics.signedIn,
    overflow,
    scaleBad,
    scrollW: metrics.scrollW,
    innerW: metrics.innerW,
    rootFontPx: metrics.rootFontPx,
    mainWidthPx: Math.round(metrics.mainWidthPx),
    theme: metrics.theme,
    darkmode: metrics.darkmode,
    logoHasFour: metrics.logoHasFour,
  };
}

const browser = await chromium.launch({ headless: true });

async function runPass(viewport, require4k) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('pageerror', (err) => consoleErrors.push(String(err)));
  page.on('response', (res) => {
    if (res.status() >= 400) consoleErrors.push(`HTTP ${res.status()} ${res.url()}`);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  await login(page);
  const results = [];
  for (const id of featureIds) {
    try {
      results.push(await checkPage(page, id, require4k));
    } catch (err) {
      results.push({ id, ok: false, hits: [String(err)], overflow: false, scaleBad: false });
    }
  }
  await context.close();
  return {
    viewport: `${viewport.width}x${viewport.height}`,
    total: results.length,
    passed: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok),
    theme: results[0]?.theme,
    darkmode: results[0]?.darkmode,
    logoOk: results.some((r) => r.logoHasFour),
    sample4k: require4k ? { rootFontPx: results[0]?.rootFontPx, mainWidthPx: results[0]?.mainWidthPx } : undefined,
    consoleErrors: consoleErrors.slice(0, 20),
  };
}

const desktop = await runPass({ width: 1440, height: 900 }, false);
const uhd4k = await runPass({ width: 3840, height: 2160 }, true);
await browser.close();

const allOk =
  desktop.failed.length === 0 &&
  uhd4k.failed.length === 0 &&
  desktop.consoleErrors.length === 0 &&
  uhd4k.consoleErrors.length === 0 &&
  uhd4k.theme === 'monokai-milk' &&
  uhd4k.darkmode === 'true' &&
  desktop.logoOk &&
  uhd4k.logoOk;

console.log(JSON.stringify({ allOk, desktop, uhd4k }, null, 2));
process.exit(allOk ? 0 : 1);
