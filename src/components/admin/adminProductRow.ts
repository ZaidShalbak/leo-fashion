import type { Product, ProductImage, ProductVariant } from "@prisma/client";

/** One row of the admin products list/grid, already localized and priced. */
export type ProductRow = Pick<Product, "id" | "title" | "slug" | "status" | "basePriceCents"> & {
  displayTitle: string;
  brandName: string | null;
  categoryTitle: string | null;
  /** Live sale price, when a sale applies; basePriceCents is then the old price. */
  salePriceCents: number | null;
  variants: Pick<ProductVariant, "id" | "size" | "color" | "inventoryQuantity">[];
  images: Pick<ProductImage, "url" | "altText">[];
};
