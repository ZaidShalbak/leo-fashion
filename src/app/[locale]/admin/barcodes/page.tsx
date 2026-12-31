import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { ImageIcon } from "lucide-react";
import type { Prisma } from "@prisma/client";

import { db } from "@/server/db";
import { requireStaff } from "@/server/auth";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BarcodeCell } from "@/components/admin/BarcodeCell";
import { BarcodeLookup } from "@/components/admin/BarcodeLookup";
import { ExtraBarcodes } from "@/components/admin/ExtraBarcodes";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/barcodes">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AdminBarcodes" });
  return { title: t("metaTitle") };
}

function firstParam(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function AdminBarcodesPage({
  searchParams,
}: PageProps<"/[locale]/admin/barcodes">) {
  await requireStaff();
  const t = await getTranslations("AdminBarcodes");

  const params = await searchParams;
  const query = firstParam(params.q).trim().slice(0, 100);
  const missingOnly = firstParam(params.missing) === "1";

  const where: Prisma.ProductVariantWhereInput = {
    ...(missingOnly ? { barcode: null } : {}),
    ...(query
      ? {
          OR: [
            { product: { title: { contains: query, mode: "insensitive" } } },
            { sku: { contains: query, mode: "insensitive" } },
            { barcode: { contains: query.toUpperCase() } },
            { extraBarcodes: { some: { barcode: { contains: query.toUpperCase() } } } },
          ],
        }
      : {}),
  };

  const [variants, totalCount, linkedCount] = await Promise.all([
    db.productVariant.findMany({
      where,
      orderBy: [{ product: { title: "asc" } }, { size: "asc" }, { color: "asc" }],
      take: 500,
      include: {
        extraBarcodes: { orderBy: { barcode: "asc" }, select: { barcode: true } },
        product: {
          select: {
            title: true,
            images: { orderBy: { position: "asc" }, select: { url: true, color: true } },
          },
        },
      },
    }),
    db.productVariant.count(),
    db.productVariant.count({ where: { barcode: { not: null } } }),
  ]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold tracking-tight">{t("heading")}</h1>
        <p className="text-muted-foreground max-w-2xl text-sm">{t("intro")}</p>
      </div>

      <BarcodeLookup />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <form className="flex flex-wrap items-center gap-3">
          <Input
            name="q"
            defaultValue={query}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchPlaceholder")}
            className="h-9 w-64"
          />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="missing" value="1" defaultChecked={missingOnly} className="size-4" />
            {t("missingOnly")}
          </label>
          <Button type="submit" size="sm" variant="outline">
            {t("filter")}
          </Button>
        </form>
        <p className="text-muted-foreground text-sm">
          {t("countSummary", { linked: linkedCount, total: totalCount })}
        </p>
      </div>

      {variants.length === 0 ? (
        <p className="text-muted-foreground py-10 text-center text-sm">{t("empty")}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-14" />
              <TableHead>{t("columnProduct")}</TableHead>
              <TableHead>{t("columnSizeColor")}</TableHead>
              <TableHead>{t("columnSku")}</TableHead>
              <TableHead>{t("columnStock")}</TableHead>
              <TableHead>{t("columnBarcode")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {variants.map((variant) => {
              const images = variant.product.images;
              const image = images.find((i) => i.color === variant.color) ?? images[0];
              return (
                <TableRow key={variant.id}>
                  <TableCell>
                    <div className="bg-muted flex size-10 items-center justify-center overflow-hidden rounded-md">
                      {image ? (
                        <Image
                          src={image.url}
                          alt=""
                          width={40}
                          height={40}
                          className="size-10 object-cover"
                        />
                      ) : (
                        <ImageIcon className="text-muted-foreground size-4" aria-hidden="true" />
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="font-medium">{variant.product.title}</TableCell>
                  <TableCell>
                    {variant.size} / {variant.color}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{variant.sku}</TableCell>
                  <TableCell>{variant.inventoryQuantity}</TableCell>
                  <TableCell>
                    <BarcodeCell
                      variantId={variant.id}
                      initialBarcode={variant.barcode}
                      label={t("barcodeFieldLabel", {
                        product: variant.product.title,
                        size: variant.size,
                        color: variant.color,
                      })}
                    />
                    <ExtraBarcodes
                      variantId={variant.id}
                      barcodes={variant.extraBarcodes.map((b) => b.barcode)}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
