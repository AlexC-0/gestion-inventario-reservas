BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT current_database() AS database, current_user AS actor;
SELECT p.sku, s.physical, s.reserved, s.physical-s.reserved AS available,
       COALESCE(SUM(m.delta),0)::bigint AS ledger,
       s.physical=COALESCE(SUM(m.delta),0) AND s.reserved=0 AS reconciled
FROM p12.products p JOIN p12.stock s ON s.product_id=p.id
LEFT JOIN p12.movements m ON m.product_id=p.id
GROUP BY p.sku,s.physical,s.reserved ORDER BY p.sku;
COMMIT;
