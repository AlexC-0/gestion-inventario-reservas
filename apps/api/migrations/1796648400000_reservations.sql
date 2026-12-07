-- Up Migration
CREATE TABLE p12.reservations (
  id uuid PRIMARY KEY,
  created_by uuid NOT NULL REFERENCES p12.users(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 500),
  creation_operation_id uuid NOT NULL UNIQUE REFERENCES p12.operations(id),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','CANCELLED','CONFIRMED')),
  cancelled_by uuid REFERENCES p12.users(id),
  cancelled_at timestamptz,
  cancel_reason text,
  CHECK (
    (status='CANCELLED' AND cancelled_by IS NOT NULL AND cancelled_at IS NOT NULL
      AND cancel_reason IS NOT NULL AND length(trim(cancel_reason)) BETWEEN 1 AND 500)
    OR (status IN ('ACTIVE','CONFIRMED') AND cancelled_by IS NULL AND cancelled_at IS NULL AND cancel_reason IS NULL)
  )
);
CREATE INDEX ON p12.reservations(status,created_at DESC,id DESC);
CREATE INDEX ON p12.reservations(created_by,created_at DESC,id DESC);
CREATE TABLE p12.reservation_lines (
  id uuid PRIMARY KEY,
  reservation_id uuid NOT NULL REFERENCES p12.reservations(id),
  product_id uuid NOT NULL REFERENCES p12.products(id),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 1000000),
  UNIQUE(reservation_id,product_id)
);
CREATE INDEX ON p12.reservation_lines(product_id,reservation_id);
CREATE TABLE p12.reservation_events (
  id uuid PRIMARY KEY,
  reservation_id uuid NOT NULL REFERENCES p12.reservations(id),
  actor_id uuid NOT NULL REFERENCES p12.users(id),
  type text NOT NULL CHECK (type IN ('CREATED','CANCELLED','CONFIRMED')),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  operation_id uuid NOT NULL UNIQUE REFERENCES p12.operations(id),
  UNIQUE(reservation_id,type)
);
CREATE UNIQUE INDEX reservation_one_terminal_event ON p12.reservation_events(reservation_id)
WHERE type IN ('CANCELLED','CONFIRMED');
REVOKE ALL ON p12.reservations,p12.reservation_lines,p12.reservation_events FROM PUBLIC;
GRANT SELECT,INSERT ON p12.reservations,p12.reservation_lines,p12.reservation_events TO p12_runtime;
GRANT UPDATE(status,cancelled_by,cancelled_at,cancel_reason) ON p12.reservations TO p12_runtime;
-- Down Migration
-- La reversión destructiva requiere una decisión y un respaldo específicos.
