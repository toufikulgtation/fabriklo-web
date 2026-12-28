-- Fabriklo P0 backend fixes:
-- 1) Order.restocked: set atomically with the CANCELLED transition so
--    cancel-restock happens exactly once per order.
-- 2) ContactMessage: real persistence for POST /api/contact
--    (admin inbox: GET|PATCH /api/admin/contact).

ALTER TABLE "Order" ADD COLUMN "restocked" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "ContactMessage" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "subject" TEXT,
    "message" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'new',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ContactMessage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ContactMessage_status_createdAt_idx" ON "ContactMessage"("status", "createdAt");
