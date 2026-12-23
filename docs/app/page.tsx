import { HomePage } from "@/components/home/home-page"
import { getAllDocs } from "@/lib/docs"
import { StructuredData } from "@/components/structured-data"
import { version } from "../package.json"
import {
  HOME_LAST_MODIFIED,
  HOME_TITLE,
  ORGANIZATION_ID,
  pageMetadata,
  REPOSITORY_URL,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_ORIGIN,
  siteUrl,
  SOFTWARE_ID,
  WEBSITE_ID,
} from "@/lib/seo"

export const metadata = {
  ...pageMetadata(HOME_TITLE, SITE_DESCRIPTION, "/"),
  title: { absolute: HOME_TITLE },
}

const software = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  "@id": SOFTWARE_ID,
  name: SITE_NAME,
  alternateName: ["Cadre", "cadre-ai"],
  description: SITE_DESCRIPTION,
  url: siteUrl(),
  publisher: { "@id": ORGANIZATION_ID },
  applicationCategory: "DeveloperApplication",
  softwareVersion: version,
  softwareRequirements: "Node.js 18 or newer, Git and a supported coding agent",
  isAccessibleForFree: true,
  license: siteUrl("/LICENSE.txt"),
  installUrl: siteUrl("/getting-started/"),
  sameAs: [REPOSITORY_URL, "https://www.npmjs.com/package/cadre-ai"],
}

const source = {
  "@context": "https://schema.org",
  "@type": "SoftwareSourceCode",
  "@id": `${siteUrl()}#source`,
  name: SITE_NAME,
  codeRepository: REPOSITORY_URL,
  programmingLanguage: "TypeScript",
  license: software.license,
  publisher: software.publisher,
  targetProduct: { "@id": SOFTWARE_ID },
}

const website = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": WEBSITE_ID,
  name: SITE_NAME,
  publisher: { "@id": ORGANIZATION_ID },
  // Google can use the canonical hostname if it cannot select a brand name.
  alternateName: ["Cadre", "cadre-ai", new URL(SITE_ORIGIN).hostname],
  url: siteUrl(),
  description: SITE_DESCRIPTION,
  dateModified: HOME_LAST_MODIFIED,
  inLanguage: "en",
  about: { "@id": SOFTWARE_ID },
  sameAs: software.sameAs,
}

export default function Page() {
  return (
    <>
      <StructuredData data={website} />
      <StructuredData data={software} />
      <StructuredData data={source} />
      <HomePage docs={getAllDocs()} />
    </>
  )
}
