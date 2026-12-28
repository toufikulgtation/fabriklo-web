-- Notification click target (admin path), e.g. /admin/orders/<id>
ALTER TABLE "AdminNotification" ADD COLUMN "link" TEXT;
