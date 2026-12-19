-- Solo se ejecuta durante la creación del clúster en un volumen vacío.
DO $$
DECLARE
  installation text := btrim(pg_read_file('/run/secrets/identity'), E'\n\r ');
BEGIN
  IF current_user <> 'inventory_bootstrap' OR current_database() <> 'postgres'
     OR installation !~ '^(demo|trial):[0-9a-f]{32}$'
     OR current_setting('cluster_name') <> 'inventory-' || split_part(installation, ':', 1)
     OR current_setting('data_directory') <> '/var/lib/postgresql/18/docker'
     OR current_setting('server_version_num')::integer / 10000 <> 18 THEN
    RAISE EXCEPTION 'Identidad de instalación no válida';
  END IF;
  EXECUTE format('COMMENT ON DATABASE postgres IS %L', 'inventory:compose:' || installation);
END;
$$;
