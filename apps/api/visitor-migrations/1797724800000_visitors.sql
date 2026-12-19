-- Instalación independiente. El dominio y sus restricciones proceden de las migraciones de inventario.
CREATE TABLE p12.resource_identity (
  project text NOT NULL CHECK (project='inventory'),
  database_name text PRIMARY KEY,
  database_oid oid NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('demo','trial')),
  installation text NOT NULL,
  version int NOT NULL,
  ready boolean NOT NULL DEFAULT false,
  CHECK (database_name IN ('inventory_'||purpose||'_a','inventory_'||purpose||'_b'))
);

CREATE SCHEMA visitor;
REVOKE ALL ON SCHEMA visitor FROM PUBLIC;
CREATE UNIQUE INDEX one_visitor ON p12.sessions ((true));
-- FOR SHARE requiere UPDATE sobre alguna columna. La identidad y el rol permanecen protegidos.
ALTER TABLE p12.users ADD COLUMN lock_guard boolean NOT NULL DEFAULT false CHECK (NOT lock_guard);
CREATE TABLE visitor.initial_users (LIKE p12.users);
CREATE TABLE visitor.initial_products (LIKE p12.products);
CREATE TABLE visitor.initial_stock (LIKE p12.stock);
CREATE TABLE visitor.initial_operations (LIKE p12.operations);
CREATE TABLE visitor.initial_movements (LIKE p12.movements);
CREATE TABLE visitor.initial_catalog (LIKE p12.catalog_audit);

GRANT USAGE ON SCHEMA p12,visitor TO visitor_runtime;
GRANT SELECT ON p12.resource_identity,p12.users,p12.sessions,p12.products,p12.stock,p12.movements,
  p12.operations,p12.reservations,p12.reservation_lines,p12.reservation_events TO visitor_runtime;
GRANT INSERT ON p12.operations,p12.reservations,p12.reservation_lines,p12.reservation_events,p12.movements TO visitor_runtime;
GRANT UPDATE(lock_guard) ON p12.users TO visitor_runtime;
GRANT UPDATE(response) ON p12.operations TO visitor_runtime;
GRANT UPDATE(physical,reserved) ON p12.stock TO visitor_runtime;
GRANT UPDATE(status,cancelled_by,cancelled_at,cancel_reason,confirmed_by,confirmed_at,confirm_reason)
  ON p12.reservations TO visitor_runtime;
