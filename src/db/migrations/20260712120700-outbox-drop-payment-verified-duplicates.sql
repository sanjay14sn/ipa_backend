-- Migration: 20260712120700-outbox-drop-payment-verified-duplicates
-- Partner-flow revamp step 5e: PAYMENT_VERIFIED and BILLING_PAYMENT_CAPTURED are
-- merged into the single PAYMENT_CAPTURED event ('billing.payment-captured' on
-- the wire). Every historical 'payment.verified' outbox row was always published
-- alongside an identical 'billing.payment-captured' twin; after the merge no
-- listener exists for the old name — a pending twin would be "dispatched" to
-- nobody and marked published (silently lost). Drop the undispatched ones.

BEGIN;

DELETE FROM outbox_events
WHERE "eventName" = 'payment.verified' AND status <> 'PUBLISHED';

COMMIT;
