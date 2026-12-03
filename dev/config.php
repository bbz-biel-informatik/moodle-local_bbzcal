<?php  // Moodle configuration for the local bbzcal development instance (see dev/docker-compose.yml).

unset($CFG);
global $CFG;
$CFG = new stdClass();

$CFG->dbtype    = 'mysqli';
$CFG->dblibrary = 'native';
$CFG->dbhost    = 'db';
$CFG->dbname    = 'moodle';
$CFG->dbuser    = 'moodleuser';
$CFG->dbpass    = 'moodleuser';
$CFG->prefix    = 'mdl_';
$CFG->dboptions = array(
  'dbpersist' => 0,
  'dbport' => '',
  'dbsocket' => '',
  'dbcollation' => 'utf8mb4_unicode_ci',
);

$CFG->wwwroot   = getenv('BBZCAL_WWWROOT') ?: 'http://localhost:8090';
$CFG->dataroot  = '/var/www/moodledata';
$CFG->admin     = 'admin';
$CFG->theme     = 'boost';
$CFG->directorypermissions = 0777;

// Development: show all PHP errors and never cache templates or strings, so changes to the
// plugin are visible on the next page load. Theme CSS stays cached (themedesignermode makes every
// page about a second slower): after changing styles.css, run `dev/dev.sh php admin/cli/purge_caches.php --theme`.
$CFG->debug = E_ALL;
$CFG->debugdisplay = 1;
$CFG->cachetemplates = false;
$CFG->langstringcache = false;
$CFG->noemailever = true;

// Absolute path: this file is symlinked into the Moodle root, so __DIR__ would point to dev/.
require_once('/var/www/html/lib/setup.php');
