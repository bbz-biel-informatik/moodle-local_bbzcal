import { test, expect, type Browser, type Page } from '@playwright/test';
import { fx, pageAs, openCalendar, eventEntry, eventId, dayCell, postEvent, dayTimestamp, uniqueTitle, sesskey } from './helpers';

const modal = (page: Page) => page.locator('.local_bbzcal_modal');

async function save(page: Page) {
  await Promise.all([page.waitForURL(/calendar\.php/), modal(page).locator('input[type=submit]').click()]);
}

test('teacher adds, edits and deletes an event through the calendar', async ({ browser }) => {
  const teacher = await pageAs(browser, 'lehrer1');
  const student = await pageAs(browser, 'schueler1');
  const title = uniqueTitle('Test Quiz');
  const renamed = uniqueTitle('Test Quiz verschoben');
  const now = new Date();

  // Add on the 15th.
  await openCalendar(teacher, 'inf23a_mathe');
  await dayCell(teacher, 15).locator('.add').click();
  await expect(modal(teacher)).toBeVisible();
  await expect(modal(teacher).locator('input.date')).toHaveValue(`15.${now.getUTCMonth() + 1}.${now.getUTCFullYear()}`);
  await modal(teacher).locator('input.title').fill(title);
  await save(teacher);
  await expect(dayCell(teacher, 15).locator('.event', { hasText: title })).toBeVisible();
  await expect(eventEntry(teacher, title)).toHaveClass(/editable/);

  // Students of the class see it in all their courses.
  await openCalendar(student, 'inf23a_deutsch');
  await expect(dayCell(student, 15).locator('.event', { hasText: title })).toBeVisible();

  // Edit.
  await openCalendar(teacher, 'inf23a_mathe');
  await eventEntry(teacher, title).click();
  await expect(modal(teacher).locator('input.title')).toHaveValue(title);
  await modal(teacher).locator('input.title').fill(renamed);
  await save(teacher);
  await expect(eventEntry(teacher, renamed)).toBeVisible();
  await expect(eventEntry(teacher, title)).toHaveCount(0);

  // Delete.
  await eventEntry(teacher, renamed).click();
  await Promise.all([teacher.waitForURL(/calendar\.php/), modal(teacher).locator('.trash').click()]);
  await expect(eventEntry(teacher, renamed)).toHaveCount(0);
  await openCalendar(student, 'inf23a_deutsch');
  await expect(eventEntry(student, renamed)).toHaveCount(0);
});

test('the dialog closes without saving', async ({ browser }) => {
  const page = await pageAs(browser, 'lehrer1');
  await openCalendar(page, 'inf23a_mathe');
  await dayCell(page, 3).locator('.add').click();
  await expect(modal(page)).toBeVisible();
  await modal(page).locator('.bbzcal_close').click();
  await expect(modal(page)).toBeHidden();
});

test.describe('create.php refuses changes from users who do not teach the course', () => {
  for (const username of ['schueler1', 'assistent', 'lehrer2'] as const) {
    test(`${username} cannot add an event to INF23a Mathematik`, async ({ browser }) => {
      const page = await pageAs(browser, username);
      await openCalendar(page, username === 'lehrer2' ? 'inf23a_englisch' : 'inf23a_mathe');
      const title = uniqueTitle(`Forged by ${username}`);
      await postEvent(page, {
        course_id: fx.courses.inf23a_mathe.id,
        timestamp: dayTimestamp(8),
        title,
        sesskey: await sesskey(page),
      });

      const teacher = await pageAs(browser, 'lehrer1');
      await openCalendar(teacher, 'inf23a_mathe');
      await expect(eventEntry(teacher, title)).toHaveCount(0);
    });
  }

  test('a student cannot delete an event', async ({ browser }) => {
    const page = await pageAs(browser, 'schueler1');
    await openCalendar(page, 'inf23a_mathe');
    await postEvent(page, {
      course_id: fx.courses.inf23a_mathe.id,
      id: fx.events.algebra.id,
      delete: '1',
      sesskey: await sesskey(page),
    });
    await openCalendar(page, 'inf23a_mathe');
    await expect(eventEntry(page, fx.events.algebra.title)).toBeVisible();
  });
});

test('after saving, the calendar returns to the month that was shown', async ({ browser }) => {
  const page = await pageAs(browser, 'lehrer1');
  const now = new Date();
  const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
  await openCalendar(page, 'inf23a_mathe', nextMonth);
  const title = uniqueTitle('Nächster Monat');
  await dayCell(page, 6).locator('.add').click();
  await modal(page).locator('input.title').fill(title);
  await save(page);
  expect(new URL(page.url()).searchParams.get('date')).toBe(nextMonth);
  await expect(dayCell(page, 6).locator('.event', { hasText: title })).toBeVisible();
  await eventEntry(page, title).click();
  await Promise.all([page.waitForURL(/calendar\.php/), modal(page).locator('.trash').click()]);
  await expect(eventEntry(page, title)).toHaveCount(0);
});

test('a title longer than 255 characters is shortened instead of failing', async ({ browser }) => {
  const page = await pageAs(browser, 'lehrer1');
  await openCalendar(page, 'inf23a_mathe');
  const title = uniqueTitle('Lang') + ' ' + 'x'.repeat(300);
  await dayCell(page, 27).locator('.add').click();
  await modal(page).locator('input.title').fill(title);
  await save(page);
  const entry = dayCell(page, 27).locator('.event', { hasText: title.slice(0, 40) });
  await expect(entry).toBeVisible();
  expect(await entry.getAttribute('data-title')).toBe(title.slice(0, 255));
  await entry.click();
  await Promise.all([page.waitForURL(/calendar\.php/), modal(page).locator('.trash').click()]);
  await expect(entry).toHaveCount(0);
});

test.describe('create.php security', () => {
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

  test('a teacher cannot delete another teacher\'s event', async ({ browser }) => {
    const title = uniqueTitle('Englisch Prüfung');
    const id = await lehrer2Event(browser, title);
    try {
      // lehrer1 posts the id of lehrer2's event together with the id of a course lehrer1 teaches.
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
      await openCalendar(attacker, 'inf23a_mathe');
      await expect(eventEntry(attacker, 'Übernommen')).toHaveCount(0);
    } finally {
      await cleanUp(browser, title);
    }
  });

  test('posts without a session key are refused (CSRF)', async ({ browser }) => {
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

  test('saving never redirects to another website', async ({ browser }) => {
    const page = await pageAs(browser, 'lehrer1');
    await openCalendar(page, 'inf23a_mathe');
    for (const location of ['https://example.org/', '//example.org/']) {
      const response = await postEvent(page, {
        course_id: fx.courses.inf23a_mathe.id, id: fx.events.algebra.id, timestamp: dayTimestamp(10),
        title: fx.events.algebra.title, location, return_date: location, sesskey: await sesskey(page),
      });
      const target = new URL(response.headers()['location'] ?? '', 'http://localhost:8090');
      expect(target.host, location).toBe('localhost:8090');
      expect(target.pathname).toBe('/local/bbzcal/calendar.php');
    }
  });
});
