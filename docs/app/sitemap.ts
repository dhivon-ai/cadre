import type { MetadataRoute } from "next"

import { getAllDocs } from "@/lib/docs"
import { HOME_LAST_MODIFIED, siteUrl } from "@/lib/seo"

export const dynamic = "force-static"

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: siteUrl(), lastModified: HOME_LAST_MODIFIED },
    ...getAllDocs().map((doc) => ({
      url: siteUrl(`${doc.href}/`),
      lastModified: doc.lastModified,
    })),
  ]
}
