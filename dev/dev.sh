#!/usr/bin/env bash
# Local Moodle for developing and testing local_bbzcal.
#
#   dev/dev.sh setup     build, start, install Moodle, seed test data, take a snapshot (first run: a few minutes)
#   dev/dev.sh up        start the containers
#   dev/dev.sh down      stop the containers (data is kept)
#   dev/dev.sh reset     restore the database to the freshly seeded snapshot (seconds)
#   dev/dev.sh destroy   remove containers, volumes, snapshot and fixtures
#   dev/dev.sh php ...   run a PHP CLI script inside Moodle, e.g. dev/dev.sh php admin/cli/purge_caches.php
#   dev/dev.sh sql       open a MySQL shell on the Moodle database
#   dev/dev.sh shell     open a shell in the Moodle container
#   dev/dev.sh logs      follow the Apache/PHP log
set -euo pipefail
cd "$(dirname "$0")"

export BBZCAL_PORT="${BBZCAL_PORT:-8090}"
URL="http://localhost:$BBZCAL_PORT"
SNAPSHOT=.snapshot/moodle.sql

dc() { docker compose "$@"; }
php_cli() { dc exec -T -u www-data moodle php "$@"; }
mysql_root() { dc exec -T -e MYSQL_PWD=rootpassword db mysql -uroot "$@"; }

installed() {
  [ -n "$(mysql_root -N moodle -e "SHOW TABLES LIKE 'mdl_config'" 2>/dev/null)" ]
}

snapshot() {
  mkdir -p .snapshot
  dc exec -T -e MYSQL_PWD=rootpassword db mysqldump -uroot --single-transaction --skip-lock-tables moodle > "$SNAPSHOT"
  echo "Snapshot written to dev/$SNAPSHOT"
}

cmd_setup() {
  dc up -d --build --wait
  if installed; then
    echo "Moodle is already installed. Use 'dev/dev.sh reset' for a clean state or 'dev/dev.sh destroy' to start over."
  else
    echo "Installing Moodle (takes a few minutes)..."
    php_cli admin/cli/install_database.php --agree-license --lang=en \
      --fullname="BBZ Kalender Dev" --shortname=bbzdev \
      --adminuser=admin --adminpass='Admin1234!' --adminemail=admin@example.com
    echo "Seeding test data..."
    php_cli local/bbzcal/dev/seed.php
    snapshot
  fi
  echo
  echo "Moodle runs at $URL (admin / Admin1234!, test users: see dev/fixtures.json)"
}

cmd_reset() {
  [ -f "$SNAPSHOT" ] || { echo "No snapshot found. Run 'dev/dev.sh setup' first."; exit 1; }
  dc up -d --wait
  mysql_root moodle < "$SNAPSHOT"
  php_cli admin/cli/purge_caches.php
  echo "Database restored to the seeded snapshot."
}

cmd_destroy() {
  dc down -v
  rm -rf .snapshot fixtures.json
}

case "${1:-}" in
  setup) cmd_setup ;;
  up) dc up -d --wait; echo "Moodle runs at $URL" ;;
  down) dc down ;;
  reset) cmd_reset ;;
  destroy) cmd_destroy ;;
  php) shift; php_cli "$@" ;;
  sql) dc exec -e MYSQL_PWD=rootpassword db mysql -uroot moodle ;;
  shell) dc exec -u www-data moodle bash ;;
  logs) dc logs -f moodle ;;
  *) sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
