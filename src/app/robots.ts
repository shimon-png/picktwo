import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/utils";

/**
 * /robots.txt (Shimon, Dec 1 2026): public pages are open; personal, admin and API screens stay out of search.
 * Which battle pages get indexed is decided per page (noindex rules in lib/seo.ts), not here.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/admin",
          "/api/",
          "/activity",
          "/ask",
          "/email",
          "/go/",
          "/messages",
          "/onboarding",
          "/people-like-you",
          "/post",
          "/priority",
          "/settings",
          "/signin",
          "/signup",
          "/you",
          "/b/*/like-you",
          "/b/*/published",
          "/b/*/report",
        ],
      },
    ],
    sitemap: appUrl("/sitemap.xml"),
  };
}
