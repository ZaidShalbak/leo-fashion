-- CreateEnum
CREATE TYPE "OrderChannel" AS ENUM ('online', 'in_store');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('cash', 'card');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "cashReceivedCents" INTEGER,
ADD COLUMN     "channel" "OrderChannel" NOT NULL DEFAULT 'online',
ADD COLUMN     "paymentMethod" "PaymentMethod";

-- CreateIndex
CREATE INDEX "Order_channel_createdAt_idx" ON "Order"("channel", "createdAt");

