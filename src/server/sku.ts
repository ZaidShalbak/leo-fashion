import type { Prisma } from "@prisma/client";

import { buildSku, firstFreeSku } from "@/lib/sku";

type Db = Prisma.TransactionClient;

/**
 * Gives every variant without a SKU an automatic one (see src/lib/sku.ts),
 * unique against the database and against the other variants in the same
 * batch. Variants that already have a SKU keep it. The unique index on
 * ProductVariant.sku is still the final guard against a race.
 */
export async function fillMissingSkus<
  T extends { sku?: string | null; size: string; color: string },
>(
  db: Db,
  input: {
    productId: string;
    brandName: string | null | undefined;
    variants: T[];
  }
): Promise<(T & { sku: string })[]> {
  const bases = input.variants.map((v) =>
    v.sku
      ? null
      : buildSku({
          brandName: input.brandName,
          productId: input.productId,
          size: v.size,
          color: v.color,
        })
  );
  const wanted = [...new Set(bases.filter((b): b is string => b !== null))];
  const existing =
    wanted.length === 0
      ? []
      : await db.productVariant.findMany({
          where: { OR: wanted.map((base) => ({ sku: { startsWith: base } })) },
          select: { sku: true },
        });
  const taken = new Set<string>(existing.map((e) => e.sku));
  for (const v of input.variants) if (v.sku) taken.add(v.sku);

  return input.variants.map((v, i) => {
    const base = bases[i];
    if (base === null) return { ...v, sku: v.sku as string };
    const sku = firstFreeSku(base, taken);
    taken.add(sku);
    return { ...v, sku };
  });
}

/** fillMissingSkus for a single variant. */
export async function fillMissingSku<
  T extends { sku?: string | null; size: string; color: string },
>(
  db: Db,
  input: {
    productId: string;
    brandName: string | null | undefined;
    variant: T;
  }
): Promise<T & { sku: string }> {
  const [filled] = await fillMissingSkus(db, {
    ...input,
    variants: [input.variant],
  });
  if (!filled) throw new Error("fillMissingSku: no variant returned");
  return filled;
}
