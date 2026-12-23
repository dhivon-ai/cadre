import type { Metadata } from "next"

export const SITE_NAME = "Dhivon Cadre"
export const SITE_ORIGIN = "https://cadre.dhivon.ai"
export const HOME_TITLE =
  "Dhivon Cadre (cadre-ai) | Spec-driven development for AI coding agents"
export const HOME_LAST_MODIFIED = "2026-12-23"
export const SITE_DESCRIPTION =
  "Dhivon Cadre (cadre-ai) is an open-source framework for spec-driven development with OpenAI Codex, Claude Code, Zed Agent and Antigravity."

// Match next.config.ts when exporting the documentation under a base path.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || ""

export function siteUrl(path = "/") {
  return new URL(`${basePath}${path}`, SITE_ORIGIN).href
}

export function pageMetadata(
  title: string,
  description: string,
  path: string
): Metadata {
  const displayTitle = path === "/" ? title : `${title} | Dhivon Cadre`
  return {
    title,
    description,
    alternates: { canonical: siteUrl(path) },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: "en_US",
      title: displayTitle,
      description,
      url: siteUrl(path),
      images: [
        {
          url: siteUrl("/brand/cadre-social.png"),
          width: 1200,
          height: 630,
          alt: "Dhivon Cadre — Measure twice, code once.",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: displayTitle,
      description,
      images: [
        {
          url: siteUrl("/brand/cadre-social.png"),
          alt: "Dhivon Cadre — Measure twice, code once.",
        },
      ],
    },
  }
}

export const WEBSITE_ID = `${siteUrl()}#website`
export const SOFTWARE_ID = `${siteUrl()}#software`
export const REPOSITORY_URL = "https://github.com/dhivon-ai/cadre"
export const ORGANIZATION_ID = "https://dhivon.ai/#organization"
export const organization = {
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": ORGANIZATION_ID,
  name: "Dhivon AI",
  url: "https://dhivon.ai",
  logo: siteUrl("/brand/dhivon.svg"),
  sameAs: ["https://github.com/dhivon-ai"],
}
