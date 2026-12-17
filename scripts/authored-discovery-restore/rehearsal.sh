# Sourced by the patched disposable rehearsal only.
fingerprint_migration=migrations/0034_authored_discovery_fingerprint.up.sql
fingerprint_id=0034_authored_discovery_fingerprint
fingerprint_sha=b6f213d450736060b13fd3276b7eb86a58a784add35d2e41c111437375ca4195

install_fingerprint() {
  {
    printf 'BEGIN; SET LOCAL ROLE restore_owner;\n'
    cat "$fingerprint_migration"
    printf "\nINSERT INTO public.physcratic_production_migrations VALUES ('%s','%s','verified');\nCOMMIT;\n" \
      "$fingerprint_id" "$fingerprint_sha"
  } | "$1" >/dev/null
}

data_snapshot() {
  "${d[@]}" exec "$container" pg_dump -h /var/run/postgresql -U postgres --data-only \
    --restrict-key=OrganicRestoreSyntheticSnapshot physcratic_restore_test
}

reject_unchanged() {
  data_snapshot > "$scratch/fingerprint-before.sql"
  reject "$@"
  data_snapshot > "$scratch/fingerprint-after.sql"
  cmp -s "$scratch/fingerprint-before.sql" "$scratch/fingerprint-after.sql"
}

fingerprint_refusals() {
  local unexpected='Authored fingerprint restore composition is not reviewed'
  local future='Installed erasure revision is not reviewed'
  local index=public.authored_revision_statement_v1_idx
  local fn='public.authored_statement_v1(jsonb,integer)'
  local row="WHERE id='$fingerprint_id'"
  local down=migrations/0034_authored_discovery_fingerprint.down.sql

  variant original-approval original-approval
  reject_unchanged "$future" reconcile original-approval original-approval
  variant wrong-composition wrong-composition
  reject_unchanged 'Approval does not match the disposable target or schema' reconcile wrong-composition wrong-composition

  target -c "INSERT INTO physcratic_production_migrations VALUES ('0035_unknown',repeat('0',64),'verified')"
  reject_unchanged "$future" reconcile
  target -c "DELETE FROM physcratic_production_migrations WHERE id='0035_unknown'"
  target -c "UPDATE physcratic_production_migrations SET sha256=repeat('0',64) $row"
  reject_unchanged "$unexpected" reconcile
  target -c "UPDATE physcratic_production_migrations SET sha256='$fingerprint_sha',result='pending' $row"
  reject_unchanged "$unexpected" reconcile
  target -c "UPDATE physcratic_production_migrations SET result='verified' $row"
  target -c "ALTER TABLE physcratic_production_migrations DROP CONSTRAINT physcratic_production_migrations_pkey;
    INSERT INTO physcratic_production_migrations VALUES ('$fingerprint_id',repeat('0',64),'verified')"
  reject_unchanged "$unexpected" reconcile
  target -c "DELETE FROM physcratic_production_migrations $row AND sha256<> '$fingerprint_sha';
    ALTER TABLE physcratic_production_migrations ADD PRIMARY KEY(id)"

  target -c "ALTER FUNCTION $fn STABLE"
  reject_unchanged "$unexpected" reconcile
  target -c "ALTER FUNCTION $fn IMMUTABLE; ALTER FUNCTION $fn OWNER TO restore_runtime"
  reject_unchanged "$unexpected" reconcile
  target -c "ALTER FUNCTION $fn OWNER TO restore_owner; SET ROLE restore_owner; REVOKE EXECUTE ON FUNCTION $fn FROM PUBLIC"
  reject_unchanged "$unexpected" reconcile
  target -c "SET ROLE restore_owner; GRANT EXECUTE ON FUNCTION $fn TO PUBLIC; GRANT SELECT ON authored_revision TO restore_runtime"
  reject_unchanged "$unexpected" reconcile
  target -c 'SET ROLE restore_owner; REVOKE SELECT ON authored_revision FROM restore_runtime'

  target -c "ALTER INDEX $index SET (fillfactor=70)"
  reject_unchanged "$unexpected" reconcile
  target -c "ALTER INDEX $index RESET (fillfactor); UPDATE pg_catalog.pg_index SET indisvalid=false WHERE indexrelid='$index'::regclass"
  reject_unchanged "$unexpected" reconcile
  target -c "UPDATE pg_catalog.pg_index SET indisvalid=true WHERE indexrelid='$index'::regclass; DROP INDEX $index"
  reject_unchanged "$unexpected" reconcile

  # Restore the exact objects after the disposable catalogue mutations. Keep the ledger unchanged.
  { printf 'BEGIN; SET LOCAL ROLE restore_owner;\n'; tail -n 2 "$down"; cat "$fingerprint_migration"; printf '\nCOMMIT;\n'; } | target >/dev/null
  [[ $(rollback_state) == t ]]
  echo 'PASS composition, ledger, function, index and privilege refusals with unchanged target data'
}
