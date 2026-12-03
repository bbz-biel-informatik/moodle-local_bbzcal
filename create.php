<?php

// Creates, updates or deletes a calendar entry. Posted by the dialog in templates/modal.mustache.

require(__DIR__ . '/../../config.php');

global $DB, $USER;

$id = optional_param('id', 0, PARAM_INT);
$delete = optional_param('delete', '', PARAM_ALPHANUM) === '1';
// The calendar page to return to.
$return_course_id = required_param('return_courseid', PARAM_INT);
$return_date = optional_param('return_date', '', PARAM_ALPHANUMEXT);

if ($id) {
  // Update or delete: the entry's own course decides, never the posted course_id.
  $existing = $DB->get_record('local_bbzcal', ['id' => $id], '*', MUST_EXIST);
  $course_id = (int)$existing->course_id;
} else {
  $course_id = required_param('course_id', PARAM_INT);
}

$course = $DB->get_record('course', ['id' => $course_id], '*', MUST_EXIST);
require_login($course);
require_sesskey();

// Only editing teachers of the entry's course may change it.
$usr = new local_bbzcal\user($USER->id);
if (!in_array($course_id, $usr->get_teacher_course_ids($DB))) {
  throw new moodle_exception('nopermissions', 'error', '', get_string('course_nav_item', 'local_bbzcal'));
}

if ($delete) {
  if ($id) {
    $DB->delete_records('local_bbzcal', ['id' => $id]);
  }
} else {
  $item = new stdClass();
  $item->date = required_param('timestamp', PARAM_INT);
  // The column holds 255 characters.
  $item->title = core_text::substr(trim(required_param('title', PARAM_TEXT)), 0, 255);
  if ($id) {
    $item->id = $id;
    $DB->update_record('local_bbzcal', $item);
  } else {
    $item->course_id = $course_id;
    $DB->insert_record('local_bbzcal', $item);
  }
}

// Back to the calendar the user came from. Built here rather than taken from the request, so the
// form cannot be used to redirect to another site.
$return_params = ['courseid' => $return_course_id];
if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $return_date)) {
  $return_params['date'] = $return_date;
}
redirect(new moodle_url('/local/bbzcal/calendar.php', $return_params));
