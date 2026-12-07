BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT current_database() AS database, current_user AS actor;
WITH movement_totals AS (
 SELECT product_id,SUM(delta)::bigint AS physical_ledger FROM p12.movements GROUP BY product_id
), reservation_totals AS (
 SELECT l.product_id,SUM(l.quantity)::bigint AS active_reserved
 FROM p12.reservation_lines l JOIN p12.reservations r ON r.id=l.reservation_id
 WHERE r.status='ACTIVE' GROUP BY l.product_id
)
SELECT 'BALANCE'::text AS kind,p.id AS product_id,p.sku,s.physical,s.reserved,s.physical-s.reserved AS available,
 COALESCE(m.physical_ledger,0)::bigint AS physical_ledger,COALESCE(r.active_reserved,0)::bigint AS active_reserved,
 s.physical=COALESCE(m.physical_ledger,0) AS physical_matches,s.reserved=COALESCE(r.active_reserved,0) AS reserved_matches,
 s.physical-s.reserved=COALESCE(m.physical_ledger,0)-COALESCE(r.active_reserved,0) AS available_matches,
 0<=s.reserved AND s.reserved<=s.physical AND s.physical<=1000000000 AS invariant_valid,
 s.physical=COALESCE(m.physical_ledger,0) AND s.reserved=COALESCE(r.active_reserved,0)
 AND 0<=s.reserved AND s.reserved<=s.physical AND s.physical<=1000000000 AS reconciled
FROM p12.products p JOIN p12.stock s ON s.product_id=p.id
LEFT JOIN movement_totals m ON m.product_id=p.id LEFT JOIN reservation_totals r ON r.product_id=p.id ORDER BY p.sku;

WITH line_facts AS (
 SELECT l.id,l.reservation_id,l.product_id,l.quantity,r.status,p.sku,COUNT(m.id) AS outputs,
 COUNT(m.id) FILTER(WHERE m.type<>'OUT' OR m.delta<>-l.quantity OR m.quantity<>l.quantity OR m.product_id<>l.product_id OR m.reservation_id<>l.reservation_id) AS invalid_outputs
 FROM p12.reservation_lines l JOIN p12.reservations r ON r.id=l.reservation_id JOIN p12.products p ON p.id=l.product_id
 LEFT JOIN p12.movements m ON m.reservation_line_id=l.id AND m.origin='CONFIRMATION'
 GROUP BY l.id,r.status,p.sku
), event_facts AS (
 SELECT r.id,r.status,COUNT(e.id) FILTER(WHERE e.type='CREATED') AS creations,
 COUNT(e.id) FILTER(WHERE e.type='CONFIRMED') AS confirmations,
 COUNT(e.id) FILTER(WHERE e.type='CANCELLED') AS cancellations,
 BOOL_AND(CASE WHEN e.type='CONFIRMED' THEN e.actor_id=r.confirmed_by AND e.reason=r.confirm_reason
 WHEN e.type='CANCELLED' THEN e.actor_id=r.cancelled_by AND e.reason=r.cancel_reason ELSE true END) AS metadata_matches
 FROM p12.reservations r LEFT JOIN p12.reservation_events e ON e.reservation_id=r.id GROUP BY r.id
), differences AS (
 SELECT 'CONFIRMATION_LINE'::text AS code,l.id::text AS reference,l.product_id,l.sku,
 'La línea confirmada no tiene exactamente una salida coincidente.'::text AS message
 FROM line_facts l WHERE l.status='CONFIRMED' AND (l.outputs<>1 OR l.invalid_outputs<>0)
 UNION ALL
 SELECT 'NON_CONFIRMED_OUTPUT',l.id::text,l.product_id,l.sku,'Una reserva activa o cancelada tiene una salida de confirmación.'
 FROM line_facts l WHERE l.status<>'CONFIRMED' AND l.outputs<>0
 UNION ALL
 SELECT 'RESERVATION_EVENTS',e.id::text,NULL::uuid,'Reserva '||left(e.id::text,8),'Los eventos o sus metadatos no corresponden al estado de la reserva.'
 FROM event_facts e WHERE e.creations<>1 OR
 (e.status='ACTIVE' AND e.confirmations+e.cancellations<>0) OR
 (e.status='CONFIRMED' AND (e.confirmations<>1 OR e.cancellations<>0 OR e.metadata_matches IS DISTINCT FROM true)) OR
 (e.status='CANCELLED' AND (e.cancellations<>1 OR e.confirmations<>0 OR e.metadata_matches IS DISTINCT FROM true))
 UNION ALL
 SELECT 'COMPENSATION_SOURCE',c.id::text,c.product_id,p.sku,'La compensación no invierte exactamente un movimiento original válido.'
 FROM p12.movements c JOIN p12.movements o ON o.id=c.original_movement_id JOIN p12.products p ON p.id=c.product_id
 WHERE c.origin='COMPENSATION' AND (o.origin='COMPENSATION' OR c.delta<>-o.delta OR c.product_id<>o.product_id OR c.quantity<>o.quantity)
 UNION ALL
 SELECT 'DUPLICATE_COMPENSATION',original_movement_id::text,NULL::uuid,'Movimiento '||left(original_movement_id::text,8),'El original tiene más de una compensación.'
 FROM p12.movements WHERE original_movement_id IS NOT NULL GROUP BY original_movement_id HAVING COUNT(*)>1
)
SELECT 'TRACE'::text AS kind,code,reference,product_id,sku,message,false AS reconciled FROM differences ORDER BY code,reference;
COMMIT;
