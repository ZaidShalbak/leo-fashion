-- Receipt numbers for in-store sales: digits only, so a scanner reads them
-- correctly on any keyboard layout. Values come from createInStoreSale via
-- nextval('"Order_receiptNumber_seq"'); existing rows stay NULL.
CREATE SEQUENCE "Order_receiptNumber_seq" START WITH 1001;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "receiptNumber" INTEGER;
-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "returnedQuantity" INTEGER NOT NULL DEFAULT 0;
-- AlterTable
ALTER TABLE "StoreSettings" ADD COLUMN     "posReturnWindowDays" INTEGER NOT NULL DEFAULT 14;
-- CreateTable
CREATE TABLE "Return" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "processedByUserId" TEXT,
    "refundMethod" "PaymentMethod" NOT NULL,
    "refundCents" INTEGER NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Return_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "ReturnItem" (
    "id" TEXT NOT NULL,
    "returnId" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "refundCents" INTEGER NOT NULL,
    "restocked" BOOLEAN NOT NULL,
    CONSTRAINT "ReturnItem_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "TillDay" (
    "id" TEXT NOT NULL,
    "businessDate" TEXT NOT NULL,
    "openingCashCents" INTEGER NOT NULL,
    "openedByUserId" TEXT,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "countedCashCents" INTEGER,
    "expectedCashCents" INTEGER,
    "closedByUserId" TEXT,
    "closedAt" TIMESTAMP(3),
    "note" TEXT,
    CONSTRAINT "TillDay_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE INDEX "Return_orderId_idx" ON "Return"("orderId");
-- CreateIndex
CREATE INDEX "Return_createdAt_idx" ON "Return"("createdAt");
-- CreateIndex
CREATE INDEX "ReturnItem_returnId_idx" ON "ReturnItem"("returnId");
-- CreateIndex
CREATE INDEX "ReturnItem_orderItemId_idx" ON "ReturnItem"("orderItemId");
-- CreateIndex
CREATE UNIQUE INDEX "TillDay_businessDate_key" ON "TillDay"("businessDate");
-- CreateIndex
CREATE UNIQUE INDEX "Order_receiptNumber_key" ON "Order"("receiptNumber");
-- AddForeignKey
ALTER TABLE "Return" ADD CONSTRAINT "Return_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "Return" ADD CONSTRAINT "Return_processedByUserId_fkey" FOREIGN KEY ("processedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "ReturnItem" ADD CONSTRAINT "ReturnItem_returnId_fkey" FOREIGN KEY ("returnId") REFERENCES "Return"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "ReturnItem" ADD CONSTRAINT "ReturnItem_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "TillDay" ADD CONSTRAINT "TillDay_openedByUserId_fkey" FOREIGN KEY ("openedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "TillDay" ADD CONSTRAINT "TillDay_closedByUserId_fkey" FOREIGN KEY ("closedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
