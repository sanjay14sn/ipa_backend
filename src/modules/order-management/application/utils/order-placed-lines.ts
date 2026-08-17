import type { OrderPlacedLine } from "@shared/events/domain-events.classes";

/**
 * Flattens a unified invoice preview (the shape persisted on
 * `orders.invoice_preview`) into display lines for the ORDER_PLACED event.
 * Group-priced sections emit a priced summary row followed by unpriced
 * content rows; amounts are only carried where the preview states them
 * directly — never recomputed here, so a display line can never disagree
 * with the order totals. Previews without groups (CI training, standalone
 * custom/kit re-orders) yield [] and the email falls back to an order-type
 * label.
 */
export function buildOrderPlacedLines(preview: unknown): OrderPlacedLine[] {
  const p = preview as Record<string, any> | null | undefined;
  if (!p) return [];
  const num = (v: unknown): number => Number(v ?? 0);
  const qty = (v: unknown): number => num(v) || 1;
  const out: OrderPlacedLine[] = [];

  for (const g of p.studentGroups ?? []) {
    out.push({
      name: `${g.levelName ?? "Level"} — ${g.studentName ?? "student"}`,
      quantity: 1,
      unitPrice: null,
      totalPrice: num(g.totalPrice),
    });
    for (const item of g.items ?? []) {
      out.push({
        name: String(item.name ?? "Item"),
        quantity: qty(item.quantity),
        unitPrice: null,
        totalPrice: null,
      });
    }
  }

  for (const g of p.instructorGroups ?? []) {
    for (const item of g.items ?? []) {
      out.push({
        name: g.name ? `${item.name} — ${g.name}` : String(item.name ?? "Item"),
        quantity: qty(item.quantity),
        unitPrice: null,
        totalPrice: null,
      });
    }
  }

  for (const g of p.startingKitGroups ?? []) {
    out.push({
      name: `${g.streamName ?? "Program"} starting kit`,
      quantity: qty(g.quantity),
      unitPrice: null,
      totalPrice: null,
    });
    for (const item of g.items ?? []) {
      out.push({
        name: String(item.name ?? "Item"),
        quantity: qty(item.quantity),
        unitPrice: null,
        totalPrice: null,
      });
    }
  }

  for (const g of p.customGroups ?? []) {
    for (const item of g.items ?? []) {
      out.push({
        name: g.studentName
          ? `${item.name} — ${g.studentName}`
          : String(item.name ?? "Item"),
        quantity: qty(item.quantity),
        unitPrice: num(item.unitPrice),
        totalPrice: num(item.totalPrice),
      });
    }
  }

  for (const item of p.franchiseKitGroups ?? []) {
    out.push({
      name: String(item.name ?? "Item"),
      quantity: qty(item.quantity),
      unitPrice: num(item.unitPrice),
      totalPrice: num(item.totalPrice),
    });
  }

  return out;
}
