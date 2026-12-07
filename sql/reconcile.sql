BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT current_database() AS database, current_user AS actor;
WITH movement_totals AS (
  SELECT product_id,SUM(delta)::bigint AS physical_ledger FROM p12.movements GROUP BY product_id
), reservation_totals AS (
  SELECT l.product_id,SUM(l.quantity)::bigint AS active_reserved
  FROM p12.reservation_lines l JOIN p12.reservations r ON r.id=l.reservation_id
  WHERE r.status='ACTIVE' GROUP BY l.product_id
)
SELECT p.id AS product_id,p.sku,s.physical,s.reserved,s.physical-s.reserved AS available,
  COALESCE(m.physical_ledger,0)::bigint AS physical_ledger,
  COALESCE(r.active_reserved,0)::bigint AS active_reserved,
  s.physical=COALESCE(m.physical_ledger,0) AS physical_matches,
  s.reserved=COALESCE(r.active_reserved,0) AS reserved_matches,
  s.physical-s.reserved=COALESCE(m.physical_ledger,0)-COALESCE(r.active_reserved,0) AS available_matches,
  0<=s.reserved AND s.reserved<=s.physical AND s.physical<=1000000000 AS invariant_valid,
  s.physical=COALESCE(m.physical_ledger,0) AND s.reserved=COALESCE(r.active_reserved,0)
    AND 0<=s.reserved AND s.reserved<=s.physical AND s.physical<=1000000000 AS reconciled
FROM p12.products p JOIN p12.stock s ON s.product_id=p.id
LEFT JOIN movement_totals m ON m.product_id=p.id
LEFT JOIN reservation_totals r ON r.product_id=p.id
ORDER BY p.sku;
COMMIT;
