<?php
// Seeds a fresh Moodle with test data for local_bbzcal. Run through `dev/dev.sh setup`.
//
// Courses follow the production naming of the Evento sync (moodle-admin):
// "<semester> - <class> - <subject>", e.g. "26H - INF23a - Mathematik". Semesters are computed from
// today's date, and events are placed in the current month, so the data never goes stale.
// Writes dev/fixtures.json with all ids, which the Playwright tests read.

define('CLI_SCRIPT', true);

require(__DIR__ . '/../../../config.php');
require_once($CFG->libdir . '/clilib.php');
require_once($CFG->libdir . '/testing/generator/lib.php');

const PASSWORD = 'Test1234!';

if ($DB->record_exists('user', ['username' => 'lehrer1'])) {
    cli_error('Test data already exists. Use dev/dev.sh reset, or dev/dev.sh destroy and setup to start over.');
}

\core\session\manager::set_user(get_admin());
$gen = new testing_data_generator();

// Same semester logic as moodle-admin (Shared::Semester.from_range): courses running August to
// January belong to the autumn semester (H), February to July to the spring semester (F).
function semester_of(DateTime $d): array {
    $month = (int)$d->format('n');
    $year = (int)$d->format('Y');
    if ($month >= 8) {
        return [$year, 'H'];
    }
    if ($month == 1) {
        return [$year - 1, 'H'];
    }
    return [$year, 'F'];
}
function semester_short(array $s): string {
    return sprintf('%02d%s', $s[0] % 100, $s[1]);
}
function semester_long(array $s): string {
    return $s[0] . ' ' . ($s[1] == 'F' ? 'Frühling' : 'Herbst');
}
function semester_previous(array $s): array {
    return $s[1] == 'H' ? [$s[0], 'F'] : [$s[0] - 1, 'H'];
}

$now = new DateTime('now', new DateTimeZone('UTC'));
$current = semester_of($now);
$previous = semester_previous($current);
$cur = semester_short($current);
$prev = semester_short($previous);

// Site settings close to production.
set_config('timezone', 'Europe/Zurich');
// No welcome mails on enrolment (they are not sent anyway, but each one prints a debugging trace).
set_config('sendcoursewelcomemessage', 0, 'enrol_manual');
// User tours pop up over the page and get in the way of the browser tests.
$DB->set_field('tool_usertours_tours', 'enabled', 0);

// Course custom fields, as set by the Evento sync.
$cfgen = $gen->get_plugin_generator('core_customfield');
$category = $cfgen->create_category(['component' => 'core_course', 'area' => 'course', 'itemid' => 0, 'name' => 'BBZ']);
foreach (['semester' => 'Semester', 'canonicalclassnames' => 'Klassen', 'eventoid' => 'Evento ID'] as $shortname => $name) {
    $cfgen->create_field([
        'categoryid' => $category->get('id'),
        'type' => 'text',
        'shortname' => $shortname,
        'name' => $name,
        'configdata' => ['required' => 0, 'uniquevalues' => 0, 'locked' => 0, 'visibility' => 2,
            'defaultvalue' => '', 'displaysize' => 50, 'maxlength' => 1333, 'ispassword' => 0,
            'link' => '', 'linktarget' => ''],
    ]);
}

// Users.
$userdefs = [
    'lehrer1' => ['Lea', 'Lehrer', 'Editing teacher of INF23a Mathematik + Deutsch, INF23c Physik and the previous semester INF23a Mathematik'],
    'lehrer2' => ['Luca', 'Lehrer', 'Editing teacher of INF23a Englisch, INF23b Mathematik and the general course'],
    'assistent' => ['Alex', 'Assistent', 'Non-editing teacher in INF23a Mathematik'],
    'schueler1' => ['Sara', 'Schüler', 'Student of class INF23a'],
    'schueler2' => ['Samuel', 'Schüler', 'Student of class INF23a'],
    'schueler3' => ['Sina', 'Schüler', 'Student of class INF23b'],
];
$users = [];
foreach ($userdefs as $username => [$first, $last, $description]) {
    $u = $gen->create_user([
        'username' => $username,
        'password' => PASSWORD,
        'firstname' => $first,
        'lastname' => $last,
        'email' => "$username@example.com",
    ]);
    $users[$username] = ['id' => (int)$u->id, 'username' => $username, 'password' => PASSWORD, 'description' => $description];
}

// Courses: key => [shortname, class, semester, editing teachers, other enrolments [username => role]].
$inf23a = ['schueler1' => 'student', 'schueler2' => 'student'];
$inf23b = ['schueler3' => 'student'];
$coursedefs = [
    'inf23a_mathe' => ["$cur - INF23a - Mathematik", 'INF23a', $current, ['lehrer1'], $inf23a + ['assistent' => 'teacher']],
    'inf23a_deutsch' => ["$cur - INF23a - Deutsch", 'INF23a', $current, ['lehrer1'], $inf23a],
    'inf23a_englisch' => ["$cur - INF23a - Englisch", 'INF23a', $current, ['lehrer2'], $inf23a],
    'inf23b_mathe' => ["$cur - INF23b - Mathematik", 'INF23b', $current, ['lehrer2'], $inf23b],
    // The same class in the previous semester. Its events must not show up in the current semester.
    'inf23a_mathe_prev' => ["$prev - INF23a - Mathematik", 'INF23a', $previous, ['lehrer1'], $inf23a],
    // A course without students (e.g. created by the sync before the class list arrives).
    'inf23c_physik' => ["$cur - INF23c - Physik", 'INF23c', $current, ['lehrer1'], []],
    // A general course whose shortname does not follow the "<semester> - <class> - <subject>" pattern.
    'general' => ['Infos Informatik', '', $current, ['lehrer2'], $inf23a + $inf23b],
];
$courses = [];
foreach ($coursedefs as $key => [$shortname, $class, $semester, $teachers, $enrolments]) {
    $c = $gen->create_course([
        'shortname' => $shortname,
        'fullname' => $shortname,
        'customfield_semester' => semester_long($semester),
        'customfield_canonicalclassnames' => $class,
    ]);
    foreach ($teachers as $t) {
        $gen->enrol_user($users[$t]['id'], $c->id, 'editingteacher');
    }
    foreach ($enrolments as $username => $role) {
        $gen->enrol_user($users[$username]['id'], $c->id, $role);
    }
    $courses[$key] = ['id' => (int)$c->id, 'shortname' => $shortname, 'teachers' => $teachers];
}

// Events. The plugin stores dates as midnight UTC timestamps.
function day_in_month(DateTime $month, int $day): int {
    $d = (clone $month)->modify('first day of this month')->setTime(0, 0, 0);
    $d->setDate((int)$d->format('Y'), (int)$d->format('n'), $day);
    return $d->getTimestamp();
}
$thismonth = (clone $now)->setTimezone(new DateTimeZone('UTC'));
$nextmonth = (clone $thismonth)->modify('first day of next month');
$eventdefs = [
    'algebra' => ['inf23a_mathe', $thismonth, 10, 'Prüfung Algebra'],
    'aufsatz' => ['inf23a_deutsch', $thismonth, 12, 'Aufsatz Abgabe'],
    'vocabulary' => ['inf23a_englisch', $thismonth, 17, 'Vocabulary Test'],
    'geometrie' => ['inf23b_mathe', $thismonth, 10, 'Prüfung Geometrie'],
    'alte_pruefung' => ['inf23a_mathe_prev', $thismonth, 20, 'Alte Prüfung Vorsemester'],
    'physik' => ['inf23c_physik', $thismonth, 22, 'Physik Labor'],
    'info' => ['general', $thismonth, 24, 'Infoveranstaltung'],
    'analysis' => ['inf23a_mathe', $nextmonth, 5, 'Prüfung Analysis'],
];
$events = [];
foreach ($eventdefs as $key => [$coursekey, $month, $day, $title]) {
    $date = day_in_month($month, $day);
    $id = $DB->insert_record('local_bbzcal', (object)[
        'course_id' => $courses[$coursekey]['id'],
        'date' => $date,
        'title' => $title,
    ]);
    $events[$key] = ['id' => (int)$id, 'course' => $coursekey, 'title' => $title, 'date' => gmdate('Y-m-d', $date)];
}

purge_all_caches();

$fixtures = [
    'semester' => ['current' => $cur, 'previous' => $prev],
    'admin' => ['username' => 'admin', 'password' => 'Admin1234!'],
    'users' => $users,
    'courses' => $courses,
    'events' => $events,
];
file_put_contents(__DIR__ . '/fixtures.json', json_encode($fixtures, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n");

cli_writeln("Seeded semester $cur (previous $prev): " . count($users) . ' users, ' . count($courses) . ' courses, ' . count($events) . ' events.');
cli_writeln('Users (password ' . PASSWORD . '):');
foreach ($users as $u) {
    cli_writeln(sprintf('  %-10s %s', $u['username'], $u['description']));
}
