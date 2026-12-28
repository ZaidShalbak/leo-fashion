import { getTranslations } from "next-intl/server";
import { ExternalLinkIcon, ImageIcon } from "lucide-react";

import { barcodeImageSearchUrl } from "@/lib/barcode";

/**
 * Links that search Google Images for a product's barcodes, one per colour,
 * so staff can find the item's photos and upload them above. Opens in a new
 * tab; nothing is fetched or saved by the site itself.
 */
export async function FindPhotosByBarcode({ groups }: { groups: { color: string; codes: string[] }[] }) {
  const t = await getTranslations("AdminProducts");
  const multiColor = groups.length > 1;

  return (
    <div className="space-y-2 border-t pt-4">
      <p className="text-sm font-medium">{t("findPhotosHeading")}</p>
      {groups.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("findPhotosNoBarcode")}</p>
      ) : (
        <>
          <ul className="space-y-2">
            {groups.map(({ color, codes }) => {
              const [first, ...others] = codes;
              return (
                <li key={color} className="space-y-1">
                  <a
                    href={barcodeImageSearchUrl(first!)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="border-input hover:bg-muted inline-flex min-h-10 items-center gap-2 rounded-md border bg-white px-3 text-sm font-medium"
                  >
                    <ImageIcon className="size-4" />
                    {multiColor ? (
                      <span>
                        {t("findPhotosFor")} <bdi>{color}</bdi>
                      </span>
                    ) : (
                      t("findPhotos")
                    )}
                    <ExternalLinkIcon className="text-muted-foreground size-3.5" />
                  </a>
                  {others.length > 0 && (
                    <details className="text-sm">
                      <summary className="text-muted-foreground cursor-pointer">
                        {t("findPhotosOtherTags", { count: others.length })}
                      </summary>
                      <div className="mt-1 flex flex-wrap gap-2">
                        {others.map((code) => (
                          <a
                            key={code}
                            href={barcodeImageSearchUrl(code)}
                            target="_blank"
                            rel="noopener noreferrer"
                            dir="ltr"
                            className="text-primary rounded border px-2 py-0.5 text-xs underline-offset-2 hover:underline"
                          >
                            {code}
                          </a>
                        ))}
                      </div>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="text-muted-foreground text-xs">{t("findPhotosHint")}</p>
        </>
      )}
    </div>
  );
}
