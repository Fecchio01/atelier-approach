import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test as base, type Page } from '@playwright/test';

import { auditPage, type Findings } from './audit';
import { baseURL, dataDir, outputDir } from './env';
import { account, type Persona } from './personas';
import { isStrict } from './strict';

export type ScreenRecord = Findings & { screen: string; device: string; path: string; errors: string[] };

type Capture = (screen: string, options?: { strict?: boolean }) => Promise<ScreenRecord>;

export async function signIn(page: Page, persona: Persona) {
  const { email, password } = account(persona);
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
}

export const test = base.extend<{ persona: Persona | null; errors: string[]; capture: Capture }>({
  /** Who is signed in. `test.use({ persona: null })` for a visitor. */
  persona: ['aurora.dono', { option: true }],

  // Each persona signs in once per run; later scenarios reuse the session.
  storageState: async ({ persona, browser }, use) => {
    if (!persona) return use(undefined);
    const file = path.join(dataDir, `session-${persona}.json`);
    if (!existsSync(file)) {
      const context = await browser.newContext({ baseURL, storageState: undefined });
      await signIn(await context.newPage(), persona);
      await context.storageState({ path: file });
      await context.close();
    }
    await use(file);
  },

  // Playwright requires the fixtures argument to be a destructuring pattern.
  // eslint-disable-next-line no-empty-pattern
  errors: async ({}, use) => { await use([]); },

  context: async ({ context, errors }, use) => {
    // The browser stays on this machine too: photos, fonts and maps from outside are dropped.
    await context.route((url) => !['127.0.0.1', 'localhost'].includes(url.hostname) && url.protocol.startsWith('http'), (route) => route.abort());
    context.on('weberror', (error) => errors.push(`erro na página: ${error.error().message.slice(0, 200)}`));
    context.on('response', (response) => {
      if (response.status() >= 500) errors.push(`${response.status()} em ${new URL(response.url()).pathname}`);
    });
    await use(context);
  },

  /** Saves a capture of the current screen and audits it. */
  capture: async ({ page, errors }, use, testInfo) => {
    const device = testInfo.project.name;
    await use(async (name, options = {}) => {
      // `mode/screen` files the capture under the look it was taken in.
      const [screen, mode] = name.split('/').reverse();
      await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      // Entrance transitions would otherwise be read as faded, low contrast text.
      await page.waitForTimeout(600);

      const folder = path.join(outputDir, mode ?? '', device);
      mkdirSync(folder, { recursive: true });
      const shot = { scale: 'css' as const, animations: 'disabled' as const, style: 'nextjs-portal { display: none }' };
      await page.screenshot({ ...shot, path: path.join(folder, `${screen}.png`) });
      const tall = await page.evaluate(() => !document.querySelector('dialog:modal, [role=menu]') && document.documentElement.scrollHeight > innerHeight + 1);
      if (tall) {
        await page.screenshot({ ...shot, fullPage: true, path: path.join(folder, `${screen}-inteira.png`) });
        // The headless shell forgets it is a touch screen after a whole-page capture: tell it again.
        // The session stays open on purpose: detaching it would undo what it says.
        if (testInfo.project.use.hasTouch) {
          const session = await page.context().newCDPSession(page);
          await session.send('Emulation.setTouchEmulationEnabled', { enabled: false });
          await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
        }
      }

      const findings = await auditPage(page, { minTarget: testInfo.project.use.hasTouch ? 44 : 24 });
      const record: ScreenRecord = { screen: name, device, path: new URL(page.url()).pathname, ...findings, errors: errors.splice(0) };
      writeFileSync(path.join(dataDir, `${device}--${name.replace('/', '.')}.json`), JSON.stringify(record));

      if (options.strict || isStrict(name)) {
        const { contrast, touch, clipped, covered, small, errors: pageErrors } = record;
        expect.soft({ contrast, touch, clipped, covered, small, errors: pageErrors }, `modo estrito: ${name} (${device})`)
          .toEqual({ contrast: [], touch: [], clipped: [], covered: [], small: [], errors: [] });
      }
      return record;
    });
  }
});

export { expect };

/** Opens a page and waits for its main heading, so a broken screen fails the scenario. */
export async function open(page: Page, url: string) {
  const response = await page.goto(url);
  expect(response?.status(), url).toBeLessThan(400);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  // While a screen streams in, React keeps a hidden copy of it; reading then finds everything twice.
  await expect(page.locator('body > div[hidden][id^="S:"]')).toHaveCount(0);
  // A finished build shows the screen before it can answer; nobody acts in that instant, a script does.
  await expect.poll(() => page.getByRole('heading', { level: 1 }).first().evaluate((heading) => Object.keys(heading).some((key) => key.startsWith('__reactFiber')))).toBe(true);
}
