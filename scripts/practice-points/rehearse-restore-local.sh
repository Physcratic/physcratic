#!/usr/bin/env bash
# Runs the account deletion restore rehearsal with migration 0035 installed.
# rehearse-local.sh stops before 0029, so this builds a temporary copy of the tree in which 0035
# sorts before 0025, and adds the practice point checks to the copied script. Disposable containers only.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
root=$PWD
tree=$(mktemp -d)
trap 'rm -rf -- "$tree"' EXIT
mkdir "$tree/migrations" "$tree/scripts"
for migration in migrations/00*.up.sql; do ln -s "$root/$migration" "$tree/$migration"; done
rm "$tree/migrations/0035_practice_points.up.sql"
ln -s "$root/migrations/0035_practice_points.up.sql" "$tree/migrations/0024_zz_0035_practice_points.up.sql"
cp -R scripts/account-deletion-restore scripts/account-deletion-authorization scripts/authoring-release-production "$tree/scripts/"
ln -s "$root/node_modules" "$tree/node_modules"
ln -s "$root/package.json" "$tree/package.json"

node --input-type=module - "$tree/scripts/account-deletion-restore/rehearse-local.sh" <<'JS'
import { readFileSync, writeFileSync } from 'node:fs';
const path = process.argv[2];
let script = readFileSync(path, 'utf8');
const before = (anchor, added) => {
  if (script.split(anchor).length !== 2) throw Error(`Expected one anchor: ${anchor}`);
  script = script.replace(anchor, () => added + anchor);
};
const tables = ['award', 'day', 'assist', 'settings', 'rate'].map(name => `practice_point_${name}`);
const rows = user => tables.map(table => `(SELECT count(*) FROM ${table} WHERE user_id='${user}')=1`).join(' AND ');
const none = tables.map(table => `NOT EXISTS(SELECT FROM ${table} WHERE user_id='synthetic-restore-a')`).join(' AND ');
const kept = `SELECT jsonb_build_array(${tables.map(table => `(SELECT to_jsonb(t) FROM ${table} t WHERE user_id='synthetic-restore-b')`).join(',')})`;
before("target -c 'SELECT pg_sleep(20)", `
[[ $(target -c "SELECT ${rows('synthetic-restore-a')} AND ${rows('synthetic-restore-b')}") == t ]]
target -c "${kept}" > "$scratch/points-before.json"
${tables.map(table => `target -c 'ALTER TABLE ${table} DROP CONSTRAINT ${table}_user_id_fkey'
reject 'Account erasure foreign keys differ from the reviewed fixture' reconcile
target -c 'ALTER TABLE ${table} ADD CONSTRAINT ${table}_user_id_fkey FOREIGN KEY (user_id) REFERENCES "user"(id) ON DELETE CASCADE'`).join('\n')}
target -c 'ALTER TABLE practice_point_award DISABLE TRIGGER ALL'
reject 'Account erasure foreign keys differ from the reviewed fixture' reconcile
target -c 'ALTER TABLE practice_point_award ENABLE TRIGGER ALL'
`);
before('[[ $(outcome target) == t ]]', `[[ $(target -c "SELECT ${none}") == t ]]
target -c "${kept}" > "$scratch/points-after.json"
cmp -s "$scratch/points-before.json" "$scratch/points-after.json"
echo 'PASS practice point rows erased with the account, other account unchanged, changed keys refused'
`);
writeFileSync(path, script);
JS
bash "$tree/scripts/account-deletion-restore/rehearse-local.sh" "$@"
