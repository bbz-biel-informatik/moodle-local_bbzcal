import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { expect, type Browser, type Page, type APIResponse } from '@playwright/test';

const root = path.resolve(__dirname, '../..');
const fixturesFile = path.join(root, 'dev/fixtures.json');

type User = { id: number; username: string; password: string; description: string };
type Course = { id: number; shortname: string; teachers: string[] };
type Event = { id: number; course: string; title: string; date: string };
export type Fixtures = {
  semester: { current: string; previous: string };
  users: Record<string, User>;
  courses: Record<string, Course>;
  events: Record<string, Event>;
};

export function loadFixtures(): Fixtures {
  if (!existsSync(fixturesFile)) {
    throw new Error('dev/fixtures.json is missing. Run `dev/dev.sh setup` first.');
  }
  return JSON.parse(readFileSync(fixturesFile, 'utf8'));
}

export const fx = loadFixtures();
export const baseURL = `http://localhost:${process.env.BBZCAL_PORT ?? '8090'}`;
export type Username = keyof typeof fx.users & string;
export type CourseKey = keyof typeof fx.courses & string;

export const authFile = (username: string) => path.join(root, 'tests/.auth', `${username}.json`);

/** A page logged in as the given test user (sessions are created in global-setup.ts). */
export async function pageAs(browser: Browser, username: Username): Promise<Page> {
  const context = await browser.newContext({ storageState: authFile(username) });
  return context.newPage();
}

export function calendarUrl(course: CourseKey, date?: string): string {
  const url = `/local/bbzcal/calendar.php?courseid=${fx.courses[course].id}`;
  return date ? `${url}&date=${date}` : url;
}

export async function openCalendar(page: Page, course: CourseKey, date?: string) {
  await page.goto(calendarUrl(course, date));
  await expectNoPluginWarnings(page);
}

/** The calendar grid. */
export const grid = (page: Page) => page.locator('.local_bbzcal.table');

/** The event entry in the grid with this exact title. */
export const eventEntry = (page: Page, title: string) =>
  grid(page).locator('.event').filter({ hasText: new RegExp(`: ${escapeRegExp(title)}\\s*$`) });

/** The day cell for a day of the displayed month. */
export const dayCell = (page: Page, day: number) =>
  grid(page).locator('.day:not(.off)').filter({ has: page.locator('.date', { hasText: new RegExp(`^${day}$`) }) });

/** PHP warnings, notices and Moodle debugging output caused by the plugin. */
export async function expectNoPluginWarnings(page: Page) {
  const body = await page.locator('body').innerText();
  expect(body).not.toMatch(/(Warning|Notice|Deprecated|Fatal error|Exception)\b.*local\/bbzcal/);
  expect(body).not.toContain('Error reading from database');
}

/** Moodle's session key of the logged-in user, needed for legitimate form posts. */
export async function sesskey(page: Page): Promise<string> {
  return page.evaluate(() => (window as any).M.cfg.sesskey);
}

export type EventForm = {
  course_id: number;
  timestamp?: number;
  title?: string;
  id?: number;
  delete?: '1';
  /** Calendar to return to; defaults to course_id. */
  return_courseid?: number;
  return_date?: string;
  /** Not used by create.php: the old version redirected to it (open redirect). */
  location?: string;
  sesskey?: string;
};

/** POST to create.php the way the calendar's form does, in the session of `page`. Does not follow redirects. */
export async function postEvent(page: Page, form: EventForm): Promise<APIResponse> {
  const data: Record<string, string> = {
    id: '',
    delete: '',
    timestamp: '',
    title: '',
    return_courseid: String(form.course_id),
  };
  for (const [k, v] of Object.entries(form)) {
    if (v !== undefined) data[k] = String(v);
  }
  return page.request.post('/local/bbzcal/create.php', { form: data, maxRedirects: 0 });
}

/** Midnight UTC timestamp of a day in the current month, as the calendar uses it. */
export function dayTimestamp(day: number, monthOffset = 0): number {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + monthOffset, day) / 1000;
}

/** Event id of an event shown in the grid, read from its data-id attribute. */
export async function eventId(page: Page, title: string): Promise<number> {
  return Number(await eventEntry(page, title).first().getAttribute('data-id'));
}

export const uniqueTitle = (label: string) => `${label} ${Date.now().toString(36)}`;

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
