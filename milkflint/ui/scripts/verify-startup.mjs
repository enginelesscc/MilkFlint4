// Exercise the emitted manifest loader with a fresh browser, including when
// JavaScript is cached or arrives well before the stylesheet.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const dist = new URL('../dist/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', dist), 'utf8'));
assert.ok(manifest.css.length);
const browser = await chromium.launch();
try {
  for (const scheme of ['new', 'light', 'failed']) {
    const page = await browser.newPage({ colorScheme: 'light', locale: scheme === 'failed' ? 'de-AT' : 'en-GB' });
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    if (scheme === 'light') await page.addInitScript(() => localStorage.setItem('milkflint.theme', 'light'));
    const css = Promise.withResolvers();
    await page.route('**/*', async (route) => {
      const { pathname } = new URL(route.request().url());
      if (manifest.css.includes(pathname)) {
        await css.promise;
        if (scheme === 'failed') return route.abort();
      }
      if (pathname === '/ubus') return route.fulfill({ status: 503 });
      const file = pathname === '/' || pathname === '/milkflint/' ? 'index.html' : pathname.slice('/milkflint/'.length);
      return route.fulfill({ path: fileURLToPath(new URL(file, dist)) });
    });
    const script = page.waitForResponse((response) => new URL(response.url()).pathname === manifest.js);
    await page.goto(scheme === 'new' ? 'http://router.test/' : 'http://router.test/milkflint/', {
      waitUntil: 'domcontentloaded',
    });
    await (await script).finished();
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.locator('#root > *').count(), 0);
    assert.equal(await page.locator('#mf-boot-paint').count(), 1);
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).colorScheme), scheme === 'light' ? 'light' : 'dark');
    css.resolve();
    if (scheme === 'failed') {
      await page.getByRole('link', { name: 'Neu laden' }).waitFor();
      assert.equal(await page.locator('#root > *').count(), 0);
    } else {
      await page.locator('#password').waitFor();
      const bounds = await page.locator('main').boundingBox();
      assert.ok(bounds && bounds.x > 0 && bounds.y > 0, 'sign-in form should be centred');
      assert.equal(await page.locator('#mf-boot-paint').count(), 0);
      assert.ok(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--background').trim()));
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
