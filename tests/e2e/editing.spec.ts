import { test, expect, type Page } from '@playwright/test';
import { fx, pageAs, openCalendar, eventEntry, dayCell, postEvent, dayTimestamp, uniqueTitle, sesskey } from './helpers';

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
