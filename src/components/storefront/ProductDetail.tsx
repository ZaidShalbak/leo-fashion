"use client";

import { useMemo, useState } from "react";

import { Link } from "@/i18n/navigation";
import { imagesForColor } from "@/lib/images";
import { ProductGallery } from "./ProductGallery";
import { VariantSelector } from "./VariantSelector";
import { WishlistButton } from "./WishlistButton";
import { ProductServiceInfo } from "./ProductServiceInfo";

type ProductImage = { id: string; url: string; altText: string | null; color: string | null };
type Variant = {
  id: string;
  size: string;
  color: string;
  priceOverrideCents: number | null;
  inventoryQuantity: number;
};

export function ProductDetail({
  productId,
  productTitle,
  brand,
  description,
  basePriceCents,
  compareAtCents,
  images,
  variants,
  cartQuantityByVariant,
  isWishlisted = false,
  pickupEnabled,
  shopWhatsApp,
}: {
  productId: string;
  productTitle: string;
  brand: { name: string; slug: string } | null;
  description: string | null;
  basePriceCents: number;
  /** Pre-sale price, when a Sale (src/lib/sales.ts) applies — null otherwise. */
  compareAtCents: number | null;
  images: ProductImage[];
  variants: Variant[];
  /** Variant id -> quantity already in the cart — see VariantSelector. */
  cartQuantityByVariant?: Record<string, number>;
  isWishlisted?: boolean;
  pickupEnabled: boolean;
  shopWhatsApp: string;
}) {
  // Same initial-selection rule VariantSelector has always used (first
  // in-stock variant, falling back to the first variant at all) — color
  // just lives here now instead, so the gallery can key off it too.
  const firstInStock = variants.find((v) => v.inventoryQuantity > 0);
  const [selectedColor, setSelectedColor] = useState(
    firstInStock?.color ?? variants[0]?.color
  );

  const galleryImages = useMemo(
    () => imagesForColor(images, selectedColor),
    [images, selectedColor]
  );

  return (
    <>
      {/* Keyed by color so the gallery resets to its first photo (rather
          than an out-of-range index) whenever the shopper switches color. */}
      <ProductGallery key={selectedColor} images={galleryImages} productTitle={productTitle} />

      <div className="space-y-6 lg:sticky lg:top-6 lg:self-start">
        <div>
          {brand && (
            <Link
              href={`/brands/${brand.slug}`}
              className="text-muted-foreground hover:text-foreground text-xs tracking-wider uppercase transition"
            >
              {brand.name}
            </Link>
          )}
          <div className="flex items-start justify-between gap-3">
            {/* <bdi>: an English title that starts with a number ("12186363 JORBRINK…")
              would otherwise be reordered by the Arabic page's direction. */}
            <h1 className="text-xl font-bold sm:text-3xl">
              <bdi>{productTitle}</bdi>
            </h1>
            <WishlistButton
              productId={productId}
              initiallyWishlisted={isWishlisted}
              className="mt-0.5 shrink-0 border border-border"
            />
          </div>
        </div>

        <VariantSelector
          productId={productId}
          basePriceCents={basePriceCents}
          compareAtCents={compareAtCents}
          variants={variants}
          selectedColor={selectedColor}
          onColorChange={setSelectedColor}
          cartQuantityByVariant={cartQuantityByVariant}
        />

        <ProductServiceInfo productTitle={productTitle} pickupEnabled={pickupEnabled} whatsApp={shopWhatsApp} />

        {description && (
          <div className="border-border border-t pt-6">
            <p className="text-muted-foreground text-[15px] leading-relaxed whitespace-pre-line">{description}</p>
          </div>
        )}
      </div>
    </>
  );
}
