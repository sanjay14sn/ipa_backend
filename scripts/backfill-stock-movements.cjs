/**
 * Backfill the stock_movements ledger from pre-ledger history.
 *
 * Why: the ledger table (20260811100000) starts empty; before it existed the
 * stock-changing flows mutated inventory_balances in place with no history.
 * Their footprints survive elsewhere, and this script replays them:
 *
 *   1. stock_adjustments                  -> MANUAL_ADJUSTMENT   (ON_HAND +/-)
 *   2. purchase_receipt_lines (+receipt)  -> SUPPLIER_RECEIVED   (ON_HAND +)
 *   3. DELIVERED shipments x order_items  -> ORDER_FULFILL       (ON_HAND -)
 *   4. outbox order-allocated/backordered -> ORDER_RESERVE/ORDER_BACKORDER (ON_ORDER +)
 *      outbox stock-released              -> ORDER_CANCEL_RELEASE (ON_ORDER -)
 *
 * outbox stock-received / stock-adjusted events are deliberately NOT used:
 * sources 1-2 are authoritative for those flows (stock-adjusted events were
 * only ever emitted for positive deltas).
 *
 * Backfilled rows carry backfilled = true and onHandAfter = NULL — the
 * historical running balance cannot be reconstructed exactly, so we do not
 * pretend to know it. `occurredAt` is taken from each source's own timestamp.
 *
 * Idempotent: refuses to run if backfilled rows already exist; --redo deletes
 * them first (live rows written by the app are never touched). Dry-run by
 * default.
 *
 * Usage (from IPA-back root, AFTER npm run migrate):
 *   node scripts/backfill-stock-movements.cjs           # dry-run
 *   node scripts/backfill-stock-movements.cjs --apply   # write
 *   node scripts/backfill-stock-movements.cjs --apply --redo  # wipe + rewrite backfill
 *
 * DB env: DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DB_NAME, DB_SSL
 */

require('dotenv').config();

const { Client } = require('pg');

function parseArgs(argv) {
  const args = { apply: false, redo: false };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--apply') args.apply = true;
    else if (argv[i] === '--redo') args.redo = true;
    else {
      console.error(`[backfill] unknown argument: ${argv[i]}`);
      process.exit(1);
    }
  }
  return args;
}

const INSERT_SQL = `
  INSERT INTO stock_movements
    ("inventoryItemId", "locationId", "movementType", bucket, "deltaQty",
     "onHandAfter", "orderId", "shipmentId", "purchaseReceiptId",
     "stockAdjustmentId", "actorAdminId", note, backfilled,
     "occurredAt", "createdAt", "updatedAt")
  VALUES ($1, $2, $3, $4, $5, NULL, $6, $7, $8, $9, $10, $11, TRUE, $12, NOW(), NOW())
`;

async function main() {
  const { apply, redo } = parseArgs(process.argv);
  const sslEnabled = process.env.DB_SSL === 'true';
  const client = new Client({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT ? Number(process.env.DB_PORT) : 5432,
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: sslEnabled ? { rejectUnauthorized: false } : false,
  });
  await client.connect();
  console.log(`[backfill] connected to ${process.env.DB_NAME} (${apply ? 'APPLY' : 'dry-run'})`);

  try {
    const tableCheck = await client.query(`SELECT to_regclass('stock_movements') AS t`);
    if (!tableCheck.rows[0].t) {
      console.error('[backfill] stock_movements does not exist — run `npm run migrate` first');
      process.exit(1);
    }

    const existing = await client.query(
      `SELECT COUNT(*)::int AS n FROM stock_movements WHERE backfilled = TRUE`,
    );
    if (existing.rows[0].n > 0 && !redo) {
      console.error(
        `[backfill] ${existing.rows[0].n} backfilled row(s) already present — pass --redo to wipe and rewrite them`,
      );
      process.exit(1);
    }

    // orders.allocationLocationId arrived with F29; older DBs fall back to 1.
    const colCheck = await client.query(
      `SELECT 1 FROM information_schema.columns
       WHERE table_name = 'orders' AND column_name = 'allocationLocationId'`,
    );
    const orderLocExpr = colCheck.rowCount
      ? `COALESCE(o."allocationLocationId", 1)`
      : `1`;

    const movements = [];

    // 1. Manual adjustments — authoritative table. Adjustments the app has
    // already written a live ledger row for are excluded, so a late --redo
    // cannot duplicate them.
    const adjustments = await client.query(`
      SELECT a.id, a."inventoryItemId", a."locationId", a."deltaQty", a.reason,
             a."adjustedBy", a."createdAt"
      FROM stock_adjustments a
      WHERE NOT EXISTS (
        SELECT 1 FROM stock_movements m
        WHERE m."stockAdjustmentId" = a.id AND m.backfilled = FALSE
      )
      ORDER BY a.id
    `);
    for (const a of adjustments.rows) {
      movements.push({
        inventoryItemId: a.inventoryItemId,
        locationId: a.locationId,
        movementType: 'MANUAL_ADJUSTMENT',
        bucket: 'ON_HAND',
        deltaQty: a.deltaQty,
        stockAdjustmentId: a.id,
        actorAdminId: a.adjustedBy,
        note: a.reason,
        occurredAt: a.createdAt,
        source: 'stock_adjustments',
      });
    }

    // 2. Goods-in — receipt lines; warehouse comes from the PO destination.
    const receipts = await client.query(`
      SELECT l."inventoryItemId", l."receivedQty", l."purchaseReceiptId",
             r."receivedBy", r."createdAt" AS "occurredAt",
             COALESCE(po."locationId", 1) AS "locationId"
      FROM purchase_receipt_lines l
      JOIN purchase_receipts r ON r.id = l."purchaseReceiptId"
      LEFT JOIN purchase_orders po ON po.id = r."purchaseOrderId"
      WHERE l."receivedQty" > 0
        AND NOT EXISTS (
          SELECT 1 FROM stock_movements m
          WHERE m."purchaseReceiptId" = r.id AND m.backfilled = FALSE
        )
      ORDER BY l.id
    `);
    for (const r of receipts.rows) {
      movements.push({
        inventoryItemId: r.inventoryItemId,
        locationId: r.locationId,
        movementType: 'SUPPLIER_RECEIVED',
        bucket: 'ON_HAND',
        deltaQty: r.receivedQty,
        purchaseReceiptId: r.purchaseReceiptId,
        actorAdminId: r.receivedBy,
        occurredAt: r.occurredAt,
        source: 'purchase_receipt_lines',
      });
    }

    // 3. Dispatches — delivered shipments; each fulfilled line left the shelf.
    const deliveries = await client.query(`
      SELECT oi."inventoryItemId", oi."fulfilledQty", oi."orderId",
             s.id AS "shipmentId", s."deliveredAt",
             ${orderLocExpr} AS "locationId"
      FROM shipments s
      JOIN orders o ON o.id = s."orderId"
      JOIN order_items oi ON oi."orderId" = s."orderId"
      WHERE s.status = 'DELIVERED' AND oi."fulfilledQty" > 0
        AND NOT EXISTS (
          SELECT 1 FROM stock_movements m
          WHERE m."shipmentId" = s.id AND m.backfilled = FALSE
        )
      ORDER BY s.id, oi.id
    `);
    for (const d of deliveries.rows) {
      movements.push({
        inventoryItemId: d.inventoryItemId,
        locationId: d.locationId,
        movementType: 'ORDER_FULFILL',
        bucket: 'ON_HAND',
        deltaQty: -d.fulfilledQty,
        orderId: d.orderId,
        shipmentId: d.shipmentId,
        occurredAt: d.deliveredAt,
        source: 'shipments',
      });
    }

    // 4. Demand commitments — allocation / backorder / cancel-release events.
    const events = await client.query(`
      SELECT "eventName", payload, COALESCE("occurredAt", "createdAt") AS "occurredAt"
      FROM outbox_events
      WHERE "eventName" IN (
        'inventory-management.order-allocated',
        'inventory-management.order-backordered',
        'inventory-management.stock-released'
      )
      ORDER BY id
    `);
    for (const e of events.rows) {
      const p = e.payload || {};
      const items = Array.isArray(p.items) ? p.items : [];
      const locationId = p.locationId ?? 1;
      for (const item of items) {
        const orderedQty = Math.max(0, item.orderedQty ?? 0);
        if (orderedQty === 0) continue;
        if (e.eventName === 'inventory-management.stock-released') {
          movements.push({
            inventoryItemId: item.inventoryItemId,
            locationId,
            movementType: 'ORDER_CANCEL_RELEASE',
            bucket: 'ON_ORDER',
            deltaQty: -orderedQty,
            orderId: p.orderId ?? null,
            occurredAt: e.occurredAt,
            source: 'outbox stock-released',
          });
        } else {
          const short = Math.max(0, item.backorderedQty ?? 0);
          movements.push({
            inventoryItemId: item.inventoryItemId,
            locationId,
            movementType: short > 0 ? 'ORDER_BACKORDER' : 'ORDER_RESERVE',
            bucket: 'ON_ORDER',
            deltaQty: orderedQty,
            orderId: p.orderId ?? null,
            occurredAt: e.occurredAt,
            source: `outbox ${e.eventName.split('.')[1]}`,
          });
        }
      }
    }

    // History can reference items/locations that were later deleted; the
    // ledger FKs (rightly) reject those, and the UI can only reach history
    // through an existing item row anyway. Skip them, loudly.
    const validItems = new Set(
      (await client.query(`SELECT id FROM inventory_items`)).rows.map((r) => r.id),
    );
    const validLocations = new Set(
      (await client.query(`SELECT id FROM inventory_locations`)).rows.map((r) => r.id),
    );
    const skipped = movements.filter(
      (m) => !validItems.has(m.inventoryItemId) || !validLocations.has(m.locationId),
    );
    const insertable = movements.filter(
      (m) => validItems.has(m.inventoryItemId) && validLocations.has(m.locationId),
    );
    if (skipped.length) {
      const skippedItems = [...new Set(skipped.map((m) => m.inventoryItemId))];
      console.log(
        `[backfill] skipping ${skipped.length} row(s) for deleted items/locations (item ids: ${skippedItems.join(', ')})`,
      );
    }

    const bySource = {};
    for (const m of insertable) bySource[m.source] = (bySource[m.source] || 0) + 1;
    console.log('[backfill] candidate rows by source:');
    for (const [source, n] of Object.entries(bySource)) {
      console.log(`  ${source}: ${n}`);
    }
    console.log(`[backfill] total: ${insertable.length}`);
    for (const m of insertable.slice(0, 5)) {
      console.log(
        `  sample: item=${m.inventoryItemId} ${m.movementType} ${m.deltaQty > 0 ? '+' : ''}${m.deltaQty} @ ${new Date(m.occurredAt).toISOString()} (${m.source})`,
      );
    }

    if (!apply) {
      console.log('[backfill] dry-run complete — re-run with --apply to write');
      return;
    }

    await client.query('BEGIN');
    if (redo) {
      const del = await client.query(`DELETE FROM stock_movements WHERE backfilled = TRUE`);
      console.log(`[backfill] --redo: deleted ${del.rowCount} previously backfilled row(s)`);
    }
    for (const m of insertable) {
      await client.query(INSERT_SQL, [
        m.inventoryItemId,
        m.locationId,
        m.movementType,
        m.bucket,
        m.deltaQty,
        m.orderId ?? null,
        m.shipmentId ?? null,
        m.purchaseReceiptId ?? null,
        m.stockAdjustmentId ?? null,
        m.actorAdminId ?? null,
        m.note ?? null,
        m.occurredAt,
      ]);
    }
    await client.query('COMMIT');
    console.log(`[backfill] wrote ${insertable.length} ledger row(s)`);
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* no open txn */
    }
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('[backfill] failed:', err);
  process.exit(1);
});
