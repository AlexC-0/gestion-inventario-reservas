-- Up Migration
ALTER TABLE p12.reservations ADD COLUMN confirmed_by uuid REFERENCES p12.users(id),
 ADD COLUMN confirmed_at timestamptz, ADD COLUMN confirm_reason text;
ALTER TABLE p12.reservations ADD CONSTRAINT reservation_confirmation_metadata CHECK (
 (status='CONFIRMED' AND confirmed_by IS NOT NULL AND confirmed_at IS NOT NULL AND confirm_reason IS NOT NULL AND length(trim(confirm_reason)) BETWEEN 1 AND 500)
 OR (status<>'CONFIRMED' AND confirmed_by IS NULL AND confirmed_at IS NULL AND confirm_reason IS NULL)
);
ALTER TABLE p12.reservation_lines ADD CONSTRAINT reservation_line_source UNIQUE(id,reservation_id,product_id,quantity);
ALTER TABLE p12.movements ADD COLUMN origin text NOT NULL DEFAULT 'MANUAL',
 ADD COLUMN reservation_id uuid REFERENCES p12.reservations(id),
 ADD COLUMN reservation_line_id uuid,
 ADD COLUMN original_movement_id uuid REFERENCES p12.movements(id);
ALTER TABLE p12.movements ADD CONSTRAINT movement_origin CHECK (origin IN ('MANUAL','CONFIRMATION','COMPENSATION'));
ALTER TABLE p12.movements ADD CONSTRAINT movement_source CHECK (
 (origin='MANUAL' AND reservation_id IS NULL AND reservation_line_id IS NULL AND original_movement_id IS NULL)
 OR (origin='CONFIRMATION' AND type='OUT' AND reservation_id IS NOT NULL AND reservation_line_id IS NOT NULL AND original_movement_id IS NULL)
 OR (origin='COMPENSATION' AND reservation_id IS NULL AND reservation_line_id IS NULL AND original_movement_id IS NOT NULL AND original_movement_id<>id)
);
ALTER TABLE p12.movements ADD CONSTRAINT confirmation_line_reference FOREIGN KEY(reservation_line_id,reservation_id,product_id,quantity)
 REFERENCES p12.reservation_lines(id,reservation_id,product_id,quantity);
ALTER TABLE p12.movements ADD CONSTRAINT movement_original_source UNIQUE(id,product_id,quantity);
ALTER TABLE p12.movements ADD CONSTRAINT compensation_original_reference FOREIGN KEY(original_movement_id,product_id,quantity)
 REFERENCES p12.movements(id,product_id,quantity);
CREATE UNIQUE INDEX movement_one_confirmation ON p12.movements(reservation_line_id) WHERE reservation_line_id IS NOT NULL;
CREATE UNIQUE INDEX movement_one_compensation ON p12.movements(original_movement_id) WHERE original_movement_id IS NOT NULL;
CREATE INDEX ON p12.movements(reservation_id) WHERE reservation_id IS NOT NULL;
CREATE TABLE p12.access_audit (
 id uuid PRIMARY KEY,
 actor_id uuid NOT NULL REFERENCES p12.users(id),
 user_id uuid NOT NULL REFERENCES p12.users(id),
 action text NOT NULL CHECK(action IN ('CREATED','UPDATED','PASSWORD_RESET')),
 before_data jsonb,
 after_data jsonb,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX ON p12.access_audit(user_id,created_at DESC,id DESC);
REVOKE ALL ON p12.access_audit FROM PUBLIC;
GRANT SELECT,INSERT ON p12.access_audit TO p12_runtime;
GRANT INSERT ON p12.users TO p12_runtime;
GRANT UPDATE(display_name,role,active,password_hash) ON p12.users TO p12_runtime;
GRANT UPDATE(confirmed_by,confirmed_at,confirm_reason) ON p12.reservations TO p12_runtime;
-- Down Migration
-- La reversión destructiva requiere una decisión y un respaldo específicos.
