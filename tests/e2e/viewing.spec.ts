import { test, expect } from '@playwright/test';
import { fx, pageAs, openCalendar, grid, eventEntry, dayCell, calendarUrl, expectNoPluginWarnings } from './helpers';

// What each role sees in the calendar. Seed data: see dev/seed.php.
const ev = fx.events;

test.describe('navigation', () => {
  test('the course menu links to the calendar', async ({ browser }) => {
    const page = await pageAs(browser, 'schueler1');
    await page.goto(`/course/view.php?id=${fx.courses.inf23a_mathe.id}`);
    await expect(page.locator(`a[href$="${calendarUrl('inf23a_mathe')}"]`).first()).toHaveText(/BBZ Kurskalender/);
  });

  test('month switcher moves between months and back to today', async ({ browser }) => {
    const page = await pageAs(browser, 'schueler1');
    await openCalendar(page, 'inf23a_mathe');
    const now = new Date();
    const monthName = (d: Date) => d.toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const current = page.locator('.dateswitcher .current p').first();
    await expect(current).toHaveText(monthName(now));
    await expect(dayCell(page, now.getUTCDate())).toHaveClass(/current/);

    await page.locator('.dateswitcher .next a').click();
    await expect(current).toHaveText(monthName(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))));
    await expect(eventEntry(page, ev.analysis.title)).toBeVisible();
    await expect(eventEntry(page, ev.algebra.title)).toHaveCount(0);

    await page.locator('.dateswitcher .previous a').click();
    await page.locator('.dateswitcher .previous a').click();
    await expect(current).toHaveText(monthName(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))));

    await page.getByRole('link', { name: 'Heute' }).click();
    await expect(current).toHaveText(monthName(now));
  });

  test('toggling edit mode returns to the same calendar', async ({ browser }) => {
    // Reported by a teacher: switching on edit mode (to delete an exam) ended in
    // "Can't find data record in database table course", because the page URL lacked courseid.
    const page = await pageAs(browser, 'lehrer1');
    const nextMonth = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
    await openCalendar(page, 'inf23a_mathe', nextMonth);
    const editMode = page.locator('.editmode-switch-form input[name=setmode]');
    for (const state of ['on', 'off']) {
      // Moodle's JS must be attached to the switch first; a click before that only flips the checkbox.
      await page.waitForLoadState('networkidle');
      await Promise.all([page.waitForNavigation(), editMode.click()]);
      expect(new URL(page.url()).searchParams.get('courseid'), `edit mode ${state}`).toBe(String(fx.courses.inf23a_mathe.id));
      await expect(grid(page)).toBeVisible();
      await expect(eventEntry(page, ev.analysis.title)).toBeVisible();
      await expectNoPluginWarnings(page);
    }
  });

  test('a link without a course gives a clear error instead of a database error', async ({ browser }) => {
    const page = await pageAs(browser, 'lehrer1');
    await page.goto('/local/bbzcal/calendar.php');
    await expect(page.locator('body')).toContainText('courseid');
    await expect(page.locator('body')).not.toContainText('invalidrecord');
  });

  test('events are on the right day', async ({ browser }) => {
    const page = await pageAs(browser, 'schueler1');
    await openCalendar(page, 'inf23a_mathe');
    await expect(dayCell(page, 10).locator('.event', { hasText: ev.algebra.title })).toBeVisible();
    await expect(dayCell(page, 12).locator('.event', { hasText: ev.aufsatz.title })).toBeVisible();
    await expect(dayCell(page, 17).locator('.event', { hasText: ev.vocabulary.title })).toBeVisible();
  });
});

test.describe('student', () => {
  test('sees the events of all courses of their class in the current semester', async ({ browser }) => {
    const page = await pageAs(browser, 'schueler1');
    await openCalendar(page, 'inf23a_mathe');
    await expect(grid(page)).toBeVisible();
    for (const e of [ev.algebra, ev.aufsatz, ev.vocabulary]) {
      await expect(eventEntry(page, e.title)).toBeVisible();
    }
  });

  test('does not see other classes or the previous semester', async ({ browser }) => {
    const page = await pageAs(browser, 'schueler1');
    await openCalendar(page, 'inf23a_mathe');
    await expect(eventEntry(page, ev.geometrie.title)).toHaveCount(0);
    await expect(eventEntry(page, ev.alte_pruefung.title)).toHaveCount(0);
    await expect(eventEntry(page, ev.physik.title)).toHaveCount(0);
  });

  test('sees the same events from any of their courses', async ({ browser }) => {
    const page = await pageAs(browser, 'schueler2');
    await openCalendar(page, 'inf23a_englisch');
    for (const e of [ev.algebra, ev.aufsatz, ev.vocabulary]) {
      await expect(eventEntry(page, e.title)).toBeVisible();
    }
    await expect(eventEntry(page, ev.geometrie.title)).toHaveCount(0);
  });

  test('of another class only sees that class', async ({ browser }) => {
    const page = await pageAs(browser, 'schueler3');
    await openCalendar(page, 'inf23b_mathe');
    await expect(eventEntry(page, ev.geometrie.title)).toBeVisible();
    for (const e of [ev.algebra, ev.aufsatz, ev.vocabulary, ev.alte_pruefung]) {
      await expect(eventEntry(page, e.title)).toHaveCount(0);
    }
  });

  test('cannot add or edit events', async ({ browser }) => {
    const page = await pageAs(browser, 'schueler1');
    await openCalendar(page, 'inf23a_mathe');
    await expect(grid(page).locator('.add')).toHaveCount(0);
    await expect(grid(page).locator('.event.editable')).toHaveCount(0);
  });
});

test.describe('editing teacher', () => {
  test('sees the events of all courses of the students in the course', async ({ browser }) => {
    const page = await pageAs(browser, 'lehrer1');
    await openCalendar(page, 'inf23a_mathe');
    for (const e of [ev.algebra, ev.aufsatz, ev.vocabulary]) {
      await expect(eventEntry(page, e.title)).toBeVisible();
    }
    for (const e of [ev.geometrie, ev.alte_pruefung, ev.physik]) {
      await expect(eventEntry(page, e.title)).toHaveCount(0);
    }
  });

  test('can edit events of own courses only; other courses are marked external', async ({ browser }) => {
    const page = await pageAs(browser, 'lehrer1');
    await openCalendar(page, 'inf23a_mathe');
    // This course.
    await expect(eventEntry(page, ev.algebra.title)).toHaveClass(/editable/);
    await expect(eventEntry(page, ev.algebra.title)).not.toHaveClass(/external/);
    // Another course of the same teacher.
    await expect(eventEntry(page, ev.aufsatz.title)).toHaveClass(/editable/);
    await expect(eventEntry(page, ev.aufsatz.title)).toHaveClass(/external/);
    // A course of another teacher.
    await expect(eventEntry(page, ev.vocabulary.title)).not.toHaveClass(/editable/);
    await expect(eventEntry(page, ev.vocabulary.title)).toHaveClass(/external/);
  });

  test('has an add button on every day of the month', async ({ browser }) => {
    const page = await pageAs(browser, 'lehrer1');
    await openCalendar(page, 'inf23a_mathe');
    const days = await grid(page).locator('.day').count();
    await expect(grid(page).locator('.add')).toHaveCount(days);
  });
});

test.describe('non-editing teacher', () => {
  test('cannot add or edit events', async ({ browser }) => {
    const page = await pageAs(browser, 'assistent');
    await openCalendar(page, 'inf23a_mathe');
    await expect(eventEntry(page, ev.algebra.title)).toBeVisible();
    await expect(grid(page).locator('.add')).toHaveCount(0);
    await expect(grid(page).locator('.event.editable')).toHaveCount(0);
  });
});
