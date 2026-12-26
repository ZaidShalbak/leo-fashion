-- CreateEnum
CREATE TYPE "FulfillmentMethod" AS ENUM ('delivery', 'pickup');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "fulfillment" "FulfillmentMethod" NOT NULL DEFAULT 'delivery';

-- AlterTable
ALTER TABLE "StoreSettings" ADD COLUMN     "pickupEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "shopAddress" TEXT,
ADD COLUMN     "shopHours" TEXT,
ADD COLUMN     "shopMapsUrl" TEXT,
ADD COLUMN     "shopWhatsApp" TEXT;
