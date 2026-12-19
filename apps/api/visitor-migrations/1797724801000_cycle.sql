CREATE OR REPLACE FUNCTION visitor.cycle(action text, previous_hash text, next_hash text, csrf text, ttl integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  previous p12.sessions%ROWTYPE;
  guest uuid;
  allowed boolean;
BEGIN
  -- Mismo cerrojo que las peticiones del dominio, exclusivo durante la sustitución.
  PERFORM pg_advisory_xact_lock(64310,1);
  SELECT i.ready AND i.project='inventory' AND i.version=1 AND i.database_name=current_database()
    AND d.datname=i.database_name AND d.oid=i.database_oid
    AND current_user='inventory_'||i.purpose||'_owner' AND d.datdba=r.oid
    AND session_user IN (current_user,'inventory_'||i.purpose||'_web')
    AND shobj_description(d.oid,'pg_database')='inventory:'||i.purpose||':'||i.installation
    AND shobj_description(r.oid,'pg_authid')=shobj_description(d.oid,'pg_database')
    AND NOT EXISTS (SELECT FROM pg_namespace n WHERE n.nspname IN ('p12','visitor') AND n.nspowner<>r.oid)
    AND NOT EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                    WHERE n.nspname IN ('p12','visitor') AND c.relkind='r' AND c.relowner<>r.oid)
    AND inet_server_port()=55432 AND inet_server_addr()='127.0.0.1'::inet
  INTO STRICT allowed
  FROM p12.resource_identity i CROSS JOIN pg_database d CROSS JOIN pg_roles r
  WHERE d.datname=current_database() AND r.rolname=current_user;
  IF allowed IS NOT TRUE THEN RAISE EXCEPTION 'Escenario no autorizado'; END IF;

  SELECT * INTO previous FROM p12.sessions;
  CASE action
    WHEN 'start' THEN
      IF previous.expires_at>clock_timestamp() THEN RETURN false; END IF;
    WHEN 'expire' THEN
      IF previous.token_hash IS NULL OR previous.expires_at>clock_timestamp() THEN RETURN false; END IF;
    WHEN 'reset','end' THEN
      IF previous_hash IS NULL OR previous.token_hash IS DISTINCT FROM previous_hash
        OR previous.expires_at<=clock_timestamp()
        OR NOT EXISTS (SELECT FROM p12.users WHERE id=previous.user_id AND role='SALES' AND active)
      THEN RETURN false; END IF;
    WHEN 'restore' THEN
      IF session_user<>current_user THEN RAISE EXCEPTION 'Restauración no autorizada'; END IF;
    ELSE RAISE EXCEPTION 'Acción desconocida';
  END CASE;

  IF EXISTS (SELECT FROM p12.access_audit) OR NOT EXISTS (SELECT FROM visitor.initial_products)
    OR EXISTS (SELECT FROM visitor.initial_users WHERE role<>'OPERATIONS')
  THEN RAISE EXCEPTION 'Escenario inicial inválido'; END IF;

  -- Solo tablas efímeras de esta plaza. Sin CASCADE ni nombres de objeto recibidos del cliente.
  TRUNCATE p12.sessions,p12.access_audit,p12.reservation_events,p12.reservation_lines,p12.reservations,
    p12.movements,p12.operations,p12.catalog_audit,p12.stock,p12.products,p12.users;
  INSERT INTO p12.users SELECT * FROM visitor.initial_users;
  INSERT INTO p12.products SELECT * FROM visitor.initial_products;
  INSERT INTO p12.stock SELECT * FROM visitor.initial_stock;
  INSERT INTO p12.operations SELECT * FROM visitor.initial_operations;
  INSERT INTO p12.movements SELECT * FROM visitor.initial_movements;
  INSERT INTO p12.catalog_audit SELECT * FROM visitor.initial_catalog;
  IF action IN ('start','reset') THEN
    IF ttl IS NULL OR ttl NOT BETWEEN 60 AND 7200 OR next_hash IS NULL OR csrf IS NULL
      OR next_hash !~ '^[a-f0-9]{64}$' OR csrf !~ '^[a-f0-9]{64}$'
    THEN RAISE EXCEPTION 'Sesión inválida'; END IF;
    guest:=gen_random_uuid();
    INSERT INTO p12.users(id,username,display_name,role,password_hash)
      VALUES(guest,'visitante','Visitante','SALES','!');
    INSERT INTO p12.sessions(token_hash,user_id,csrf_hash,expires_at)
      VALUES(next_hash,guest,csrf,clock_timestamp()+make_interval(secs=>ttl));
  END IF;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION visitor.cycle(text,text,text,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION visitor.cycle(text,text,text,text,integer) TO visitor_runtime;
