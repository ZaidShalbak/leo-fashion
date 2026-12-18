"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { PlusIcon, StarIcon, XIcon } from "lucide-react";

import { useRouter } from "@/i18n/navigation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createProduct } from "@/server/actions/admin/products";
import { uploadProductImage } from "@/server/actions/admin/images";
import { colorSwatchValue } from "@/lib/colorSwatch";
import { ProductImageDropzone } from "./ProductImageDropzone";

type Option = { id: string; label: string };

type Photo = { key: string; file: File; previewUrl: string; color: string };
type ComboFields = { price: string; qty: string; barcode: string; sku: string };

const ACCEPTED_TYPES = "image/jpeg,image/png,image/webp,image/gif";
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const SIZE_PRESETS = [
  ["S", "M", "L", "XL", "XXL"],
  ["28", "30", "32", "34", "36", "38"],
];

const comboKey = (size: string, color: string) => `${size}\u0000${color}`;

/** Lowercase ASCII words joined by hyphens, as the storefront URL wants. */
function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

const cents = (value: string) =>
  value.trim() ? Math.round(parseFloat(value.replace(",", ".")) * 100) : undefined;

const textareaClass =
  "border-input placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 flex w-full rounded-md border bg-white px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px]";

export function FormCard({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-border space-y-4 rounded-xl border bg-white p-5">
      <div>
        <h2 className="text-lg font-bold">{title}</h2>
        {hint && <p className="text-muted-foreground mt-0.5 text-sm">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

/** A list of chips with a small "add" input; Enter or a comma adds. */
function ChipInput({
  values,
  onChange,
  placeholder,
  addLabel,
  swatches = false,
}: {
  values: string[];
  onChange: (values: string[]) => void;
  placeholder: string;
  addLabel: string;
  swatches?: boolean;
}) {
  const [draft, setDraft] = useState("");

  function add(raw: string) {
    const parts = raw
      .split(/[,،]/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const next = [...values];
    for (const p of parts) if (!next.includes(p)) next.push(p);
    onChange(next);
    setDraft("");
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {values.map((value) => {
        const swatch = swatches ? colorSwatchValue(value) : null;
        return (
          <span
            key={value}
            className="bg-primary/10 text-primary inline-flex h-9 items-center gap-2 rounded-full ps-3 pe-1.5 text-sm font-semibold"
          >
            {swatch && (
              <span
                className="border-border size-3.5 rounded-full border"
                style={{ background: swatch }}
                aria-hidden="true"
              />
            )}
            {value}
            <button
              type="button"
              onClick={() => onChange(values.filter((v) => v !== value))}
              aria-label={`${value} ✕`}
              className="hover:bg-primary/15 flex size-6 items-center justify-center rounded-full"
            >
              <XIcon className="size-3.5" aria-hidden="true" />
            </button>
          </span>
        );
      })}
      <span className="inline-flex items-center gap-1">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add(draft);
            }
          }}
          onBlur={() => add(draft)}
          placeholder={placeholder}
          className="border-input h-9 w-32 rounded-full border border-dashed bg-white px-3 text-sm outline-none focus:border-solid"
        />
        <button
          type="button"
          onClick={() => add(draft)}
          className="text-primary inline-flex h-9 items-center gap-1 rounded-full px-2 text-sm font-semibold"
        >
          <PlusIcon className="size-4" aria-hidden="true" />
          {addLabel}
        </button>
      </span>
    </div>
  );
}

/**
 * New product, in one page: names and descriptions in both languages,
 * photos, every size × colour combination (generated from the chosen sizes
 * and colours, each with its own quantity, barcode and optional price),
 * and price/brand/categories on the side. Saving creates the product
 * (createProduct), uploads the photos, then opens the edit page.
 */
export function NewProductForm({
  collections,
  brands,
}: {
  collections: Option[];
  brands: Option[];
}) {
  const t = useTranslations("AdminProducts");
  const router = useRouter();
  const [titleAr, setTitleAr] = useState("");
  const [title, setTitle] = useState("");
  const [descriptionAr, setDescriptionAr] = useState("");
  const [description, setDescription] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [sizes, setSizes] = useState<string[]>([]);
  const [colors, setColors] = useState<string[]>([]);
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [fields, setFields] = useState<Record<string, ComboFields>>({});
  const [manualSku, setManualSku] = useState(false);
  const [price, setPrice] = useState("");
  const [cost, setCost] = useState("");
  const [brandId, setBrandId] = useState(brands[0]?.id ?? "");
  const [selectedCollections, setSelectedCollections] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const barcodeRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  const autoSlug = slugify(title);
  const effectiveSlug = slugEdited ? slugify(slug) : autoSlug;

  // Free the photo previews when the form goes away.
  const photosRef = useRef(photos);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.previewUrl)), []);

  const combos = useMemo(
    () =>
      colors.flatMap((color) =>
        sizes
          .map((size) => ({ size, color, key: comboKey(size, color) }))
          .filter((c) => !removed.has(c.key))
      ),
    [sizes, colors, removed]
  );

  function fieldsOf(key: string): ComboFields {
    return fields[key] ?? { price: "", qty: "", barcode: "", sku: "" };
  }

  function setField(key: string, patch: Partial<ComboFields>) {
    setFields((prev) => ({
      ...prev,
      [key]: { ...(prev[key] ?? { price: "", qty: "", barcode: "", sku: "" }), ...patch },
    }));
  }

  function addPhotos(files: File[]) {
    setPhotos((prev) => [
      ...prev,
      ...files.map((file) => ({
        key: crypto.randomUUID(),
        file,
        previewUrl: URL.createObjectURL(file),
        color: "",
      })),
    ]);
  }

  function removePhoto(key: string) {
    setPhotos((prev) => {
      const photo = prev.find((p) => p.key === key);
      if (photo) URL.revokeObjectURL(photo.previewUrl);
      return prev.filter((p) => p.key !== key);
    });
  }

  function makeMain(key: string) {
    setPhotos((prev) => {
      const photo = prev.find((p) => p.key === key);
      return photo ? [photo, ...prev.filter((p) => p.key !== key)] : prev;
    });
  }

  function toggleCollection(id: string) {
    setSelectedCollections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function save(status: "draft" | "active") {
    setError(null);
    const baseTitle = title.trim() || titleAr.trim();
    if (!baseTitle) return setError(t("errorNameRequired"));
    if (!price.trim() || Number.isNaN(parseFloat(price))) return setError(t("errorPriceRequired"));
    if (!brandId) return setError(t("errorBrandRequired"));
    if (combos.length === 0) return setError(t("errorNoCombos"));

    const costCents = cents(cost);
    const variants = combos.map(({ size, color, key }) => {
      const f = fieldsOf(key);
      return {
        size,
        color,
        sku: manualSku ? f.sku.trim() || undefined : undefined,
        barcode: f.barcode.trim() || undefined,
        priceOverrideCents: cents(f.price),
        costCents,
        inventoryQuantity: Math.max(0, parseInt(f.qty || "0", 10) || 0),
      };
    });

    startTransition(async () => {
      const result = await createProduct({
        title: baseTitle,
        titleAr: titleAr.trim() || undefined,
        slug: effectiveSlug || `product-${Date.now().toString(36)}`,
        description: description.trim() || undefined,
        descriptionAr: descriptionAr.trim() || undefined,
        basePriceCents: cents(price) ?? 0,
        status,
        brandId,
        collectionIds: [...selectedCollections],
        variants,
      });
      if (!result.success) {
        setError(
          result.errorCode && result.barcode
            ? t(`barcodeError_${result.errorCode}`, { barcode: result.barcode })
            : result.error
        );
        return;
      }

      // Photos go up one at a time, main photo first, once the product exists.
      let failed = 0;
      for (const [index, photo] of photos.entries()) {
        setProgress(t("uploadingPhotos", { current: index + 1, total: photos.length }));
        const formData = new FormData();
        formData.set("productId", result.productId);
        formData.set("file", photo.file);
        if (photo.color) formData.set("color", photo.color);
        const upload = await uploadProductImage(formData);
        if (!upload.success) failed++;
      }
      router.push(
        `/admin/products/${result.productId}/edit${failed > 0 ? `?photosFailed=${failed}` : ""}`
      );
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save("active");
      }}
      className="space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{t("newProductHeading")}</h1>
        <div className="flex flex-wrap items-center gap-2">
          {progress && isPending && (
            <span className="text-muted-foreground text-sm">{progress}</span>
          )}
          <button
            type="button"
            disabled={isPending}
            onClick={() => save("draft")}
            className="border-border hover:bg-muted inline-flex min-h-10 items-center rounded-lg border bg-white px-4 font-semibold disabled:opacity-50"
          >
            {t("saveAsDraft")}
          </button>
          <button
            type="submit"
            disabled={isPending}
            className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex min-h-10 items-center rounded-lg px-5 font-semibold disabled:opacity-50"
          >
            {isPending ? t("saving") : t("publishProduct")}
          </button>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-800"
        >
          {error}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          <FormCard title={t("basicInfoHeading")}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="titleAr">{t("nameArLabel")}</Label>
                <Input
                  id="titleAr"
                  dir="rtl"
                  value={titleAr}
                  onChange={(e) => setTitleAr(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="title">{t("nameEnLabel")}</Label>
                <Input id="title" dir="ltr" value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="descriptionAr">{t("descriptionArShortLabel")}</Label>
                <textarea
                  id="descriptionAr"
                  dir="rtl"
                  rows={4}
                  value={descriptionAr}
                  onChange={(e) => setDescriptionAr(e.target.value)}
                  className={textareaClass}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="description">{t("descriptionEnLabel")}</Label>
                <textarea
                  id="description"
                  dir="ltr"
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className={textareaClass}
                />
              </div>
            </div>
            <div className="bg-muted flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-sm">
              <span className="text-muted-foreground">{t("slugAutoNote")}</span>
              {slugEdited ? (
                <input
                  dir="ltr"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  aria-label={t("slugLabel")}
                  className="border-input h-8 min-w-48 flex-1 rounded-md border bg-white px-2 font-mono text-sm"
                />
              ) : (
                <>
                  <span dir="ltr" className="font-mono font-semibold">
                    /products/{autoSlug || "…"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSlug(autoSlug);
                      setSlugEdited(true);
                    }}
                    className="text-primary font-semibold"
                  >
                    {t("editSlug")}
                  </button>
                </>
              )}
            </div>
          </FormCard>

          <FormCard title={t("imagesHeading")} hint={t("photosHint")}>
            {photos.length > 0 && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {photos.map((photo, index) => (
                  <div key={photo.key} className="border-border overflow-hidden rounded-lg border">
                    <div className="relative aspect-square">
                      {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
                      <img src={photo.previewUrl} alt="" className="size-full object-cover" />
                      {index === 0 && (
                        <span className="bg-primary absolute start-2 top-2 rounded-full px-2 py-0.5 text-xs font-bold text-white">
                          {t("mainPhoto")}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => removePhoto(photo.key)}
                        aria-label={t("remove")}
                        className="absolute end-2 top-2 flex size-8 items-center justify-center rounded-full bg-white/90 shadow"
                      >
                        <XIcon className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="space-y-1.5 p-2">
                      {colors.length > 0 && (
                        <select
                          value={photo.color}
                          onChange={(e) =>
                            setPhotos((prev) =>
                              prev.map((p) =>
                                p.key === photo.key ? { ...p, color: e.target.value } : p
                              )
                            )
                          }
                          aria-label={t("photoColourLabel")}
                          className="border-input h-8 w-full rounded-md border bg-white px-2 text-sm"
                        >
                          <option value="">{t("allColours")}</option>
                          {colors.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      )}
                      {index > 0 && (
                        <button
                          type="button"
                          onClick={() => makeMain(photo.key)}
                          className="text-primary inline-flex items-center gap-1 text-xs font-semibold"
                        >
                          <StarIcon className="size-3.5" aria-hidden="true" />
                          {t("makeMainPhoto")}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <ProductImageDropzone
              accept={ACCEPTED_TYPES}
              maxFileSizeBytes={MAX_FILE_SIZE_BYTES}
              disabled={isPending}
              onFilesSelected={addPhotos}
              onFilesRejected={() => setError(t("photoRejected"))}
              label={t("dropzoneLabel")}
              hint={t("dropzoneHint")}
              browseLabel={t("dropzoneBrowse")}
              dragActiveLabel={t("dropzoneDragActive")}
            />
          </FormCard>

          <FormCard title={t("sizesColoursHeading")} hint={t("sizesColoursHint")}>
            <div className="space-y-2">
              <Label>{t("sizesLabel")}</Label>
              <ChipInput
                values={sizes}
                onChange={setSizes}
                placeholder={t("sizePlaceholder")}
                addLabel={t("addSize")}
              />
              <div className="flex flex-wrap gap-2 pt-1">
                {SIZE_PRESETS.map((preset) => (
                  <button
                    key={preset.join()}
                    type="button"
                    onClick={() =>
                      setSizes((prev) => [...prev, ...preset.filter((s) => !prev.includes(s))])
                    }
                    className="border-border text-muted-foreground hover:text-foreground rounded-full border px-3 py-1 text-xs font-semibold"
                    dir="ltr"
                  >
                    + {preset[0]}–{preset[preset.length - 1]}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Label>{t("coloursLabel")}</Label>
              <ChipInput
                values={colors}
                onChange={setColors}
                placeholder={t("colourPlaceholder")}
                addLabel={t("addColour")}
                swatches
              />
            </div>

            {combos.length > 0 ? (
              <div className="border-border overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="bg-muted text-muted-foreground font-bold">
                    <tr>
                      <th className="px-3 py-2.5 text-start">{t("sizeColourColumn")}</th>
                      <th className="px-3 py-2.5 text-start">{t("priceColumn")}</th>
                      <th className="px-3 py-2.5 text-start">{t("quantityColumn")}</th>
                      <th className="px-3 py-2.5 text-start">{t("barcodeColumn")}</th>
                      {manualSku && <th className="px-3 py-2.5 text-start">{t("skuLabel")}</th>}
                      <th className="w-12 px-3 py-2.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-border divide-y">
                    {combos.map(({ size, color, key }, index) => {
                      const f = fieldsOf(key);
                      return (
                        <tr key={key}>
                          <td className="px-3 py-2 font-semibold whitespace-nowrap">
                            {size} · {color}
                          </td>
                          <td className="px-3 py-2">
                            <input
                              inputMode="decimal"
                              dir="ltr"
                              value={f.price}
                              onChange={(e) => setField(key, { price: e.target.value })}
                              placeholder={t("basePricePlaceholder")}
                              aria-label={`${t("priceColumn")} ${size} ${color}`}
                              className="border-input h-9 w-24 rounded-md border bg-white px-2"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              min="0"
                              inputMode="numeric"
                              dir="ltr"
                              value={f.qty}
                              onChange={(e) => setField(key, { qty: e.target.value })}
                              placeholder="0"
                              aria-label={`${t("quantityColumn")} ${size} ${color}`}
                              className="border-input h-9 w-20 rounded-md border bg-white px-2"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              ref={(el) => {
                                if (el) barcodeRefs.current.set(key, el);
                                else barcodeRefs.current.delete(key);
                              }}
                              dir="ltr"
                              value={f.barcode}
                              onChange={(e) => setField(key, { barcode: e.target.value })}
                              onKeyDown={(e) => {
                                // A scanner ends with Enter: go to the next row, don't submit.
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  const next = combos[index + 1];
                                  if (next) barcodeRefs.current.get(next.key)?.focus();
                                }
                              }}
                              placeholder={t("barcodePlaceholder")}
                              aria-label={`${t("barcodeColumn")} ${size} ${color}`}
                              className="border-input h-9 w-40 rounded-md border bg-white px-2 font-mono"
                            />
                          </td>
                          {manualSku && (
                            <td className="px-3 py-2">
                              <input
                                dir="ltr"
                                value={f.sku}
                                onChange={(e) => setField(key, { sku: e.target.value })}
                                placeholder={t("skuAutoPlaceholder")}
                                aria-label={`${t("skuLabel")} ${size} ${color}`}
                                className="border-input h-9 w-36 rounded-md border bg-white px-2 font-mono"
                              />
                            </td>
                          )}
                          <td className="px-3 py-2">
                            <button
                              type="button"
                              onClick={() => setRemoved((prev) => new Set(prev).add(key))}
                              aria-label={t("removeCombo", { size, color })}
                              className="text-muted-foreground flex size-9 items-center justify-center rounded-md hover:bg-red-50 hover:text-red-700"
                            >
                              <XIcon className="size-4" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-muted-foreground bg-muted rounded-lg px-4 py-6 text-center text-sm">
                {t("combosEmpty")}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <p className="text-muted-foreground">
                {manualSku ? t("skuManualHint") : t("skuAutoHint")}{" "}
                <button
                  type="button"
                  onClick={() => setManualSku((on) => !on)}
                  className="text-primary font-semibold"
                >
                  {manualSku ? t("skuUseAuto") : t("skuSetManually")}
                </button>
              </p>
              {removed.size > 0 && (
                <button
                  type="button"
                  onClick={() => setRemoved(new Set())}
                  className="text-primary font-semibold"
                >
                  {t("restoreCombos", { count: removed.size })}
                </button>
              )}
            </div>
          </FormCard>
        </div>

        <div className="space-y-6">
          <FormCard title={t("priceHeading")}>
            <div className="space-y-1.5">
              <Label htmlFor="price">{t("salePriceLabel")}</Label>
              <div className="relative" dir="ltr">
                <Input
                  id="price"
                  inputMode="decimal"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="ps-8 text-lg font-semibold"
                />
                <span className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 -translate-y-1/2">
                  ₪
                </span>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cost">{t("costLabel")}</Label>
              <div className="relative" dir="ltr">
                <Input
                  id="cost"
                  inputMode="decimal"
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                  className="ps-8"
                />
                <span className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 -translate-y-1/2">
                  ₪
                </span>
              </div>
              <p className="text-muted-foreground text-xs">{t("costHint")}</p>
            </div>
          </FormCard>

          <FormCard title={t("classificationHeading")}>
            <div className="space-y-1.5">
              <Label htmlFor="brand">{t("brandLabel")}</Label>
              {brands.length > 0 ? (
                <select
                  id="brand"
                  value={brandId}
                  onChange={(e) => setBrandId(e.target.value)}
                  className="border-input h-10 w-full rounded-md border bg-white px-3"
                >
                  {brands.map((brand) => (
                    <option key={brand.id} value={brand.id}>
                      {brand.label}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-muted-foreground text-sm">{t("noBrandsYet")}</p>
              )}
            </div>
            {collections.length > 0 && (
              <div className="space-y-2">
                <Label>{t("collectionsLabel")}</Label>
                <div className="flex flex-wrap gap-2">
                  {collections.map((c) => {
                    const on = selectedCollections.has(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggleCollection(c.id)}
                        className={`inline-flex h-9 items-center rounded-full border px-3 text-sm font-semibold transition ${
                          on
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border text-foreground/80 hover:bg-muted bg-white"
                        }`}
                      >
                        {c.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </FormCard>

          <p className="text-muted-foreground px-1 text-sm">{t("draftNote")}</p>
        </div>
      </div>
    </form>
  );
}
