-- Migration: 20260526120200-order-items-add-gst-columns
-- Adds per-line GST tracking on order_items so the invoice can show GST
-- per line (only for ROYALTY and MATERIAL line categories — KIT cost and
-- straight FEE lines never attract GST). `lineCategory` tags each row so
-- downstream queries can filter by category without joining inventory.

ALTER TABLE order_items
  ADD COLUMN IF NOT EXISTS "unitNetPrice"   DECIMAL(10,2),
  ADD COLUMN IF NOT EXISTS "unitGstAmount"  DECIMAL(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "lineGstAmount"  DECIMAL(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "lineCategory"   VARCHAR(16);

-- Backfill: legacy rows had a single unitPrice that already had GST baked
-- in (or not — undeterminable from history). Mirror unitNetPrice = unitPrice
-- and leave GST = 0. lineCategory stays NULL for legacy rows; new orders
-- written by CreateOrderService will populate it going forward.
UPDATE order_items
SET "unitNetPrice" = "unitPrice"
WHERE "unitNetPrice" IS NULL;

-- Optional sanity index for lineCategory-based queries (only useful once new
-- orders start populating it; harmless on legacy NULL data).
CREATE INDEX IF NOT EXISTS idx_order_items_line_category
  ON order_items ("lineCategory")
  WHERE "lineCategory" IS NOT NULL;
