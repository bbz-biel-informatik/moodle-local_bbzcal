# BBZ Calendar

Moodle plugin `local_bbzcal` ("BBZ Kurskalender"): a month calendar per course in which teachers enter
exams and deadlines. Students see the entries of all courses of their class in the current semester.
The semester is taken from the course shortname (`26H - INF23a - Mathematik`), as created by the Evento
sync in `moodle-admin`.

## Local development

Requires Docker, Node and Yarn, and the [moodle](https://github.com/bbz-biel-informatik/moodle) repo
checked out next to this one: the local Moodle is built from its production Dockerfile (same PHP, Moodle
and plugins). Set `MOODLE_REPO=/path/to/moodle` if it is somewhere else.

```bash
dev/dev.sh setup          # first time: build, install Moodle, seed test data (a few minutes)
yarn install
npx playwright install chromium
yarn test                 # run the end-to-end tests
```

Moodle then runs at http://localhost:8090 (`admin` / `Admin1234!`). The plugin folder is mounted into
the container, and template and string caching is off (the plugin has no AMD JS), so changes show up on the next page load.
CSS stays cached: after changing `styles.css`, run `dev/dev.sh php admin/cli/purge_caches.php --theme`.

The seed (`dev/seed.php`) creates test users with password `Test1234!`:

| User | Role |
|---|---|
| `lehrer1` | editing teacher of INF23a Mathematik + Deutsch, INF23c Physik (no students), INF23a Mathematik of the previous semester |
| `lehrer2` | editing teacher of INF23a Englisch, INF23b Mathematik and the general course `Infos Informatik` |
| `assistent` | non-editing teacher in INF23a Mathematik |
| `schueler1`, `schueler2` | students of class INF23a |
| `schueler3` | student of class INF23b |

Semesters and event dates are computed from today, so the data always lands in the current month.
All ids are written to `dev/fixtures.json`, which the tests read.

Other commands:

```bash
dev/dev.sh reset          # restore the freshly seeded database (seconds)
yarn test:clean           # reset, then test
dev/dev.sh up / down      # start / stop
dev/dev.sh destroy        # remove everything, then `setup` starts over
dev/dev.sh php admin/cli/purge_caches.php
dev/dev.sh sql | shell | logs
npx playwright test --ui  # interactive test runner
```

### Tests

The Playwright tests in `tests/e2e` log in as the seeded users and use the calendar like a person would:

* `viewing.spec.ts`: who sees which events, editability, month navigation.
* `editing.spec.ts`: adding, editing and deleting through the dialog; posts by users who do not teach the course are refused.
* `known-bugs.spec.ts`: bugs in the current version. Each test describes the correct behaviour and is marked
  `test.fail()`. Once a fix makes it pass, Playwright reports "expected to fail, but passed": remove the
  `test.fail()` line so the test protects the fix.

## Releasing

```bash
# Compile less/styles.less to styles.css
yarn grunt

git push
```

Then, manually trigger the "release" Github action on https://github.com/bbz-biel-informatik/moodle-local_bbzcal/actions.
