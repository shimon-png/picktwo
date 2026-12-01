import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/utils";
import { sitemapBattles } from "@/server/services/seo";

/**
 * /sitemap.xml (Shimon, Dec 1 2026): the homepage, the All results hub and every battle page that's worth indexing
 * (closed, public, enough real votes; rules in lib/seo.ts), at its readable /b/<slug>-<words> address.
 */
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const battles = await sitemapBattles().catch((e) => {
    console.error("[sitemap]", e);
    return [];
  });
  return [
    { url: appUrl("/"), changeFrequency: "daily", priority: 1 },
    { url: appUrl("/results"), changeFrequency: "hourly", priority: 0.9 },
    ...battles.map((b) => ({ url: appUrl(b.path), lastModified: b.lastModified, changeFrequency: "weekly" as const, priority: 0.7 })),
  ];
}
