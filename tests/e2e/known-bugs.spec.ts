import { test, expect as baseExpect } from '@playwright/test';
import { fx, pageAs, openCalendar, grid, eventEntry, calendarUrl } from './helpers';

// Bugs found in the current version. Each test describes the CORRECT behaviour and is marked
// test.fail(), so the suite stays green while the bug exists. When a fix makes a test pass,
// Playwright reports "expected to fail, but passed": then remove the test.fail() line, and
// the test guards against the bug coming back.

// These tests fail on purpose while the bug exists; the page is loaded when they assert, so a
// short timeout keeps them from waiting the default 5 s each.
const expect = baseExpect.configure({ timeout: 1000 });

test.describe('known bugs', () => {
  test('calendar of a course without students loads', async ({ browser }) => {
    test.fail(true, 'get_students_courses() builds "IN ()" for an empty course: SQL error');
    const page = await pageAs(browser, 'lehrer1');
    await page.goto(calendarUrl('inf23c_physik'));
    await expect(grid(page)).toBeVisible();
    await expect(eventEntry(page, fx.events.physik.title)).toBeVisible();
  });

  test('calendar of a course without " - " in its shortname shows no PHP warnings', async ({ browser }) => {
    test.fail(true, 'explode(" - ", $shortname)[1] does not exist: "Undefined array key 1"');
    const page = await pageAs(browser, 'lehrer2');
    await openCalendar(page, 'general');
  });

  test('calendar of a course without " - " in its shortname does not show older semesters', async ({ browser }) => {
    test.fail(true, 'the semester prefix is empty, so LIKE "%" matches every course of every semester');
    const page = await pageAs(browser, 'lehrer2');
    await page.goto(calendarUrl('general'));
    await expect(eventEntry(page, fx.events.alte_pruefung.title)).toHaveCount(0);
  });
});
