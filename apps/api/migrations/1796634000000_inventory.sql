-- Up Migration
CREATE SCHEMA p12;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
CREATE TABLE p12.resource_identity (
  project text NOT NULL CHECK (project='P12'),
  database_name text PRIMARY KEY CHECK (database_name IN ('p12_dev','p12_test','p12_clean')),
  purpose text NOT NULL CHECK (purpose IN ('development','test','clean'))
);
INSERT INTO p12.resource_identity VALUES
('P12',current_database(),CASE current_database() WHEN 'p12_test' THEN 'test' WHEN 'p12_clean' THEN 'clean' ELSE 'development' END);
CREATE TABLE p12.users (
  id uuid PRIMARY KEY,
  username text NOT NULL UNIQUE CHECK (username=lower(trim(username)) AND length(username) BETWEEN 3 AND 80),
  display_name text NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 120),
  role text NOT NULL CHECK (role IN ('OPERATIONS','SALES','ADMIN')),
  active boolean NOT NULL DEFAULT true,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE p12.sessions (
  token_hash text PRIMARY KEY CHECK (length(token_hash)=64),
  user_id uuid NOT NULL REFERENCES p12.users(id),
  csrf_hash text NOT NULL CHECK (length(csrf_hash)=64),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX ON p12.sessions(user_id);
CREATE TABLE p12.products (
  id uuid PRIMARY KEY,
  sku text NOT NULL UNIQUE CHECK (sku=upper(trim(sku)) AND length(sku) BETWEEN 1 AND 64),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 160),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE p12.stock (
  product_id uuid PRIMARY KEY REFERENCES p12.products(id),
  physical bigint NOT NULL DEFAULT 0,
  reserved bigint NOT NULL DEFAULT 0,
  CHECK (0<=reserved AND reserved<=physical AND physical<=1000000000)
);
CREATE TABLE p12.operations (
  id uuid PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES p12.users(id),
  key text NOT NULL CHECK (length(key) BETWEEN 1 AND 128),
  fingerprint text NOT NULL CHECK (length(fingerprint)=64),
  response jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(actor_id,key)
);
CREATE TABLE p12.movements (
  id uuid PRIMARY KEY,
  product_id uuid NOT NULL REFERENCES p12.products(id),
  actor_id uuid NOT NULL REFERENCES p12.users(id),
  operation_id uuid NOT NULL REFERENCES p12.operations(id),
  type text NOT NULL CHECK (type IN ('IN','OUT')),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 1000000),
  delta integer NOT NULL CHECK ((type='IN' AND delta=quantity) OR (type='OUT' AND delta=-quantity)),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(operation_id, product_id)
);
CREATE INDEX ON p12.movements(product_id,created_at DESC,id DESC);
CREATE TABLE p12.catalog_audit (
  id uuid PRIMARY KEY,
  product_id uuid NOT NULL REFERENCES p12.products(id),
  actor_id uuid NOT NULL REFERENCES p12.users(id),
  before_data jsonb,
  after_data jsonb NOT NULL,
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE FUNCTION p12.require_success_response() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,p12 AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM p12.operations WHERE id=NEW.id AND response IS NULL) THEN
    RAISE EXCEPTION 'operation requires success response' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER complete_operation AFTER INSERT OR UPDATE ON p12.operations
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION p12.require_success_response();
REVOKE ALL ON ALL TABLES IN SCHEMA p12 FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA p12 FROM PUBLIC;
GRANT USAGE ON SCHEMA p12 TO p12_runtime;
GRANT SELECT ON ALL TABLES IN SCHEMA p12 TO p12_runtime;
GRANT INSERT,DELETE ON p12.sessions TO p12_runtime;
GRANT INSERT ON p12.products,p12.stock,p12.operations,p12.movements,p12.catalog_audit TO p12_runtime;
GRANT UPDATE(name,active,updated_at) ON p12.products TO p12_runtime;
GRANT UPDATE(physical,reserved) ON p12.stock TO p12_runtime;
GRANT UPDATE(response) ON p12.operations TO p12_runtime;
-- Down Migration
-- La reversión destructiva requiere una decisión y un respaldo específicos.
