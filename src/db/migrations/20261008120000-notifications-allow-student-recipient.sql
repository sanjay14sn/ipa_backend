BEGIN;

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS chk_notifications_recipient_type;
ALTER TABLE notifications
  ADD CONSTRAINT chk_notifications_recipient_type
    CHECK ("recipientType" IN ('admin','franchisee','course-instructor','student'));

COMMIT;
