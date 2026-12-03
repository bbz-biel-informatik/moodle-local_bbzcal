import { chromium, type FullConfig, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { authFile, fx } from './helpers';

// Logs in every test user once and stores the session, so tests can start logged in.
export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0].use.baseURL!;
  try {
    await fetch(baseURL);
  } catch {
    throw new Error(`Moodle is not reachable at ${baseURL}. Run \`dev/dev.sh up\` (or \`dev/dev.sh setup\` the first time).`);
  }

  mkdirSync(path.dirname(authFile('x')), { recursive: true });
  const browser = await chromium.launch();
  for (const user of Object.values(fx.users)) {
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    // Moodle now and then rejects a login that is submitted this quickly ("Invalid login") although
    // the password is right; a second attempt goes through.
    let error = '';
    for (let attempt = 1; attempt <= 3; attempt++) {
      error = await logIn(page, user.username, user.password);
      if (!error) break;
    }
    if (error) {
      throw new Error(`Login failed for ${user.username}: "${error}". Is the database seeded? Try \`dev/dev.sh reset\`.`);
    }
    await context.storageState({ path: authFile(user.username) });
    await context.close();
  }
  await browser.close();
}

/** Logs in through the login form. Returns '' on success, otherwise Moodle's error message. */
async function logIn(page: Page, username: string, password: string): Promise<string> {
  await page.goto('/login/index.php', { waitUntil: 'networkidle' });
  await page.fill('#username', username);
  await page.fill('#password', password);
  await page.click('#loginbtn');
  try {
    await page.waitForURL((url) => !url.pathname.startsWith('/login/'), { timeout: 15_000 });
    return '';
  } catch {
    return (await page.locator('.alert').allInnerTexts()).join(' ').trim() || `still on ${page.url()}`;
  }
}
