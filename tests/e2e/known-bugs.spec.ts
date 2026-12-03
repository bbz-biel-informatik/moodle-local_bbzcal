import { test, expect as baseExpect, type Browser } from '@playwright/test';
import { fx, pageAs, openCalendar, grid, eventEntry, eventId, postEvent, dayTimestamp, uniqueTitle, sesskey, calendarUrl } from './helpers';

// Bugs found in the current version. Each test describes the CORRECT behaviour and is marked
// test.fail(), so the suite stays green while the bug exists. When a fix makes a test pass,
// Playwright reports "expected to fail, but passed": then remove the test.fail() line, and
// the test guards against the bug coming back.

// These tests fail on purpose while the bug exists; the page is loaded when they assert, so a
// short timeout keeps them from waiting the default 5 s each.
const expect = baseExpect.configure({ timeout: 1000 });

/** Creates an event as lehrer2 in INF23a Englisch and returns its id. */
async function lehrer2Event(browser: Browser, title: string): Promise<number> {
  const page = await pageAs(browser, 'lehrer2');
  await openCalendar(page, 'inf23a_englisch');
  await postEvent(page, { course_id: fx.courses.inf23a_englisch.id, timestamp: dayTimestamp(26), title, sesskey: await sesskey(page) });
  await openCalendar(page, 'inf23a_englisch');
  return eventId(page, title);
}

/** Deletes an event as lehrer2 again, if it still exists. */
async function cleanUp(browser: Browser, title: string) {
  const page = await pageAs(browser, 'lehrer2');
  await openCalendar(page, 'inf23a_englisch');
  if (await eventEntry(page, title).count()) {
    const id = await eventId(page, title);
    await postEvent(page, { course_id: fx.courses.inf23a_englisch.id, id, delete: '1', sesskey: await sesskey(page) });
  }
}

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

  test('a teacher cannot delete another teacher\'s event', async ({ browser }) => {
    test.fail(true, 'create.php checks the posted course_id, not the course of the event being deleted');
    const title = uniqueTitle('Englisch Prüfung');
    const id = await lehrer2Event(browser, title);
    try {
      const attacker = await pageAs(browser, 'lehrer1');
      await openCalendar(attacker, 'inf23a_mathe');
      await postEvent(attacker, { course_id: fx.courses.inf23a_mathe.id, id, delete: '1', sesskey: await sesskey(attacker) });

      const owner = await pageAs(browser, 'lehrer2');
      await openCalendar(owner, 'inf23a_englisch');
      await expect(eventEntry(owner, title)).toBeVisible();
    } finally {
      await cleanUp(browser, title);
    }
  });

  test('a teacher cannot change another teacher\'s event', async ({ browser }) => {
    test.fail(true, 'create.php checks the posted course_id, not the course of the event being updated');
    const title = uniqueTitle('Englisch Prüfung');
    const id = await lehrer2Event(browser, title);
    try {
      const attacker = await pageAs(browser, 'lehrer1');
      await openCalendar(attacker, 'inf23a_mathe');
      await postEvent(attacker, {
        course_id: fx.courses.inf23a_mathe.id, id, timestamp: dayTimestamp(26), title: 'Übernommen', sesskey: await sesskey(attacker),
      });

      const owner = await pageAs(browser, 'lehrer2');
      await openCalendar(owner, 'inf23a_englisch');
      await expect(eventEntry(owner, title)).toBeVisible();
    } finally {
      await cleanUp(browser, title);
      // The update moves the event into lehrer1's course under a new title: remove it there too.
      const lehrer1 = await pageAs(browser, 'lehrer1');
      await openCalendar(lehrer1, 'inf23a_mathe');
      if (await eventEntry(lehrer1, 'Übernommen').count()) {
        await postEvent(lehrer1, { course_id: fx.courses.inf23a_mathe.id, id, delete: '1', sesskey: await sesskey(lehrer1) });
      }
    }
  });

  test('create.php refuses posts without a session key (CSRF)', async ({ browser }) => {
    test.fail(true, 'create.php does not check sesskey, so any website can post in the name of a logged-in teacher');
    const page = await pageAs(browser, 'lehrer1');
    await openCalendar(page, 'inf23a_mathe');
    const title = uniqueTitle('CSRF');
    await postEvent(page, { course_id: fx.courses.inf23a_mathe.id, timestamp: dayTimestamp(8), title });
    await openCalendar(page, 'inf23a_mathe');
    try {
      await expect(eventEntry(page, title)).toHaveCount(0);
    } finally {
      if (await eventEntry(page, title).count()) {
        const id = await eventId(page, title);
        await postEvent(page, { course_id: fx.courses.inf23a_mathe.id, id, delete: '1', sesskey: await sesskey(page) });
      }
    }
  });

  test('create.php does not redirect to other websites', async ({ browser }) => {
    test.fail(true, 'create.php redirects to the posted "location" without checking it (open redirect)');
    const page = await pageAs(browser, 'lehrer1');
    await openCalendar(page, 'inf23a_mathe');
    const response = await postEvent(page, {
      course_id: fx.courses.inf23a_mathe.id, id: fx.events.algebra.id, timestamp: dayTimestamp(10),
      title: fx.events.algebra.title, location: 'https://example.org/', sesskey: await sesskey(page),
    });
    expect(response.headers()['location'] ?? '').not.toMatch(/^https?:\/\/example\.org/);
  });
});
