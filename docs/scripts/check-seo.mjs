import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { parse } from "parse5"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const output = path.join(root, "out")
const navigation = JSON.parse(fs.readFileSync(path.join(root, "navigation.json"), "utf8"))
const slugs = navigation.flatMap((group) => group.slugs)
const origin = fs.readFileSync(path.join(root, "lib/seo.ts"), "utf8")
  .match(/SITE_ORIGIN = "([^"]+)"/)?.[1]
if (!origin) throw new Error("Cannot resolve the configured canonical origin")
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || ""
const absolute = (route) => new URL(`${basePath}${route}`, origin).href
const packageVersion = JSON.parse(fs.readFileSync(path.join(root, "../harness/package.json"), "utf8")).version
const repository = "https://github.com/dhivon-ai/cadre"
const npm = "https://www.npmjs.com/package/cadre-ai"
const softwareId = `${absolute("/")}#software`
const websiteId = `${absolute("/")}#website`
const failures = []
const pages = new Map()
const titles = new Set()
const descriptions = new Set()
const check = (condition, message) => { if (!condition) failures.push(message) }
const attrs = (node) => Object.fromEntries((node.attrs ?? []).map(({ name, value }) => [name, value]))
const text = (node) => node.value ?? (node.childNodes ?? []).map(text).join("")

function inContent(node, container = "main") {
  for (let current = node; current; current = current.parentNode) {
    if ("hidden" in attrs(current)) return false
    if (current.tagName === container) return true
  }
  return false
}

function checkHomepage({ title, website, software, source, publisher, tagged }) {
  check(title === "Dhivon Cadre (cadre-ai) | Spec-driven development for AI coding agents", "Homepage title differs from approved title")
  check(website["@id"] === websiteId, "Homepage WebSite identity differs from article references")
  check(software["@id"] === softwareId && software.url === absolute("/"), "Incorrect software identity")
  check(source["@id"] === `${absolute("/")}#source` && source.targetProduct?.["@id"] === softwareId, "Incorrect source identity or target product")
  for (const item of [website, software, source]) {
    check(item.name === "Dhivon Cadre", `${item["@type"]}: incorrect brand`)
    check(item.publisher?.["@id"] === publisher["@id"], `${item["@type"]}: missing Dhivon publisher reference`)
  }
  for (const item of [website, software]) {
    const aliases = item.alternateName
    check(Array.isArray(aliases) && aliases.includes("Cadre") && aliases.includes("cadre-ai"), `${item["@type"]}: missing brand or package name`)
    check(Array.isArray(item.sameAs) && item.sameAs.includes(repository) && item.sameAs.includes(npm), `${item["@type"]}: missing repository or npm identity`)
  }
  check(Array.isArray(website.alternateName) && website.alternateName.includes(new URL(origin).hostname), "Missing canonical hostname fallback")
  check(software.softwareVersion === packageVersion, "Software version differs from cadre-ai")
  check(software.installUrl === absolute("/getting-started/"), "Incorrect installation URL")
  check(source.codeRepository === repository, "Incorrect source repository")
  check(software.license === absolute("/LICENSE.txt") && source.license === software.license, "Incorrect product license URL")

  const commands = tagged("code").filter((node) => inContent(node)).map((node) => text(node).trim())
  check(commands.includes("npm install -g cadre-ai\ncadre-ai install"), "Missing homepage installation commands")
  const anchors = tagged("a").filter((node) => attrs(node).href && text(node).trim())
  for (const href of [repository, npm]) {
    check(anchors.some((node) => attrs(node).href === href), `Missing homepage link to ${href}`)
  }
  const guides = anchors.filter((node) => inContent(node)).map((node) => new URL(attrs(node).href, absolute("/")).href)
  for (const route of ["/overview/", "/getting-started/", "/quickstart/", "/workflows/", "/capabilities/"]) {
    check(guides.includes(absolute(route)), `Missing direct homepage link to ${route}`)
  }
}

for (const route of ["/", ...slugs.map((slug) => `/${slug}/`)]) {
  const file = path.join(output, route, "index.html")
  if (!fs.existsSync(file)) throw new Error(`Missing export: ${file}. Run pnpm build first.`)
  const elements = []
  const walk = (node) => {
    if (node.tagName) elements.push(node)
    for (const child of node.childNodes ?? []) walk(child)
  }
  walk(parse(fs.readFileSync(file, "utf8")))
  const tagged = (tag) => elements.filter((node) => node.tagName === tag)
  const meta = (key) => tagged("meta").filter((node) => {
    const a = attrs(node)
    return a.name === key || a.property === key
  }).map((node) => attrs(node).content)
  const oneMeta = (key) => {
    const values = meta(key)
    check(values.length === 1 && Boolean(values[0]?.trim()), `${route}: expected one nonempty ${key}`)
    return values[0]
  }
  const title = tagged("title").map(text)
  check(title.length === 1 && Boolean(title[0]?.trim()), `${route}: expected one title`)
  check(!titles.has(title[0]), `${route}: duplicate title`)
  titles.add(title[0])
  const description = oneMeta("description")
  check(!descriptions.has(description), `${route}: duplicate description`)
  descriptions.add(description)
  check(tagged("h1").length === 1 && text(tagged("h1")[0]).trim(), `${route}: expected one meaningful H1`)
  check(attrs(tagged("html")[0]).lang === "en", `${route}: missing language`)
  check(tagged("main").some((node) => text(node).trim().length > 100), `${route}: missing rendered main content`)
  const canonical = tagged("link").filter((node) => attrs(node).rel === "canonical")
  check(canonical.length === 1 && attrs(canonical[0]).href === absolute(route), `${route}: incorrect canonical`)
  check(!meta("robots").some((value) => /noindex|nofollow/i.test(value)), `${route}: unexpectedly blocked from indexing`)
  check(oneMeta("og:url") === absolute(route), `${route}: Open Graph URL differs from canonical`)
  for (const key of ["og:title", "twitter:title"]) check(oneMeta(key) === title[0], `${route}: ${key} differs from title`)
  for (const key of ["og:description", "twitter:description"]) check(oneMeta(key) === description, `${route}: ${key} differs from description`)
  check(oneMeta("twitter:card") === "summary_large_image", `${route}: expected large social card`)
  check(oneMeta("og:site_name") === "Dhivon Cadre", `${route}: incorrect brand`)
  check(oneMeta("og:image:width") === "1200" && oneMeta("og:image:height") === "630", `${route}: incorrect social image dimensions`)
  check(oneMeta("theme-color") === "#ffffff", `${route}: incorrect theme color`)
  for (const key of ["og:image", "twitter:image"]) {
    const image = oneMeta(key)
    check(image === absolute("/brand/cadre-social.png"), `${route}: missing canonical share image`)
  }
  oneMeta("og:image:alt")
  oneMeta("twitter:image:alt")
  const data = tagged("script").filter((node) => attrs(node).type === "application/ld+json").flatMap((node) => {
    try { return [JSON.parse(text(node))] } catch { failures.push(`${route}: invalid JSON-LD`); return [] }
  })
  const oneEntity = (type) => {
    const matches = data.filter((item) => item?.["@type"] === type)
    check(matches.length === 1 && matches[0]["@context"] === "https://schema.org", `${route}: expected one Schema.org ${type}`)
    return matches[0] ?? {}
  }
  const article = oneEntity(route === "/" ? "WebSite" : "TechArticle")
  check(article.url === absolute(route) && article.description === description, `${route}: incorrect page structured data`)
  check(article.about?.["@id"] === softwareId, `${route}: missing software reference`)
  const publisher = oneEntity("Organization")
  check(publisher["@id"] === "https://dhivon.ai/#organization" && publisher.name === "Dhivon AI" && publisher.url === "https://dhivon.ai", `${route}: missing Dhivon organization`)
  check(publisher.logo === absolute("/brand/dhivon.svg"), `${route}: incorrect organization logo`)
  if (route === "/") {
    checkHomepage({
      title: title[0], website: article, publisher, tagged,
      software: oneEntity("SoftwareApplication"),
      source: oneEntity("SoftwareSourceCode"),
    })
  } else {
    check(article.headline === tagged("h1").map(text)[0], `${route}: article headline differs from H1`)
    check(article["@id"] === `${absolute(route)}#article` && article.mainEntityOfPage === absolute(route), `${route}: incorrect article identity`)
    check(article.publisher?.["@id"] === publisher["@id"], `${route}: missing publisher reference`)
    check(article.isPartOf?.["@id"] === websiteId, `${route}: missing canonical WebSite reference`)
    const crumbs = oneEntity("BreadcrumbList").itemListElement
    check(crumbs?.at(-1)?.item === absolute(route), `${route}: incorrect breadcrumb destination`)
  }
  for (const img of tagged("img")) check("alt" in attrs(img), `${route}: image missing alt attribute`)
  pages.set(absolute(route), {
    elements,
    dateModified: article.dateModified,
    ids: new Set(elements.map((node) => attrs(node).id).filter(Boolean)),
  })
}

// Existing public guide links are an API: reorganizing navigation must not break them.
const preservedAnchors = JSON.parse(fs.readFileSync(path.join(root, "scripts/fixtures/public-anchors.json"), "utf8"))
for (const [route, ids] of Object.entries(preservedAnchors)) {
  const page = pages.get(absolute(route))
  check(Boolean(page), `Existing public route removed: ${route}`)
  for (const id of ids) check(page?.ids.has(id), `Existing public anchor removed: ${route}#${id}`)
}

let links = 0
const directory = new Set()
for (const [url, page] of pages) {
  for (const node of page.elements.filter((element) => element.tagName === "a")) {
    const href = attrs(node).href
    if (!href || /^(mailto:|tel:)/.test(href)) continue
    const target = new URL(href, url)
    if (target.origin !== new URL(origin).origin) continue
    links += 1
    let route = target.pathname
    if (basePath && route.startsWith(`${basePath}/`)) route = route.slice(basePath.length)
    if (!path.extname(route) && !route.endsWith("/")) route += "/"
    const destination = pages.get(absolute(route))
    if (destination) {
      if (url === absolute("/overview/") && inContent(node, "article") && text(node).trim()) {
        directory.add(route)
      }
      check(!target.hash || destination.ids.has(decodeURIComponent(target.hash.slice(1))), `${url}: broken fragment ${href}`)
    } else {
      check(fs.existsSync(path.join(output, route)), `${url}: broken local link ${href}`)
    }
  }
}
for (const slug of slugs) {
  if (slug !== "overview") check(directory.has(`/${slug}/`), `Guide missing from /overview/ content: ${slug}`)
}
const sitemap = fs.readFileSync(path.join(output, "sitemap.xml"), "utf8")
const listed = new Set()
check(sitemap.match(/<loc>/g)?.length === pages.size, "Sitemap count mismatch")
for (const [, entry] of sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
  const locations = [...entry.matchAll(/<loc>([^<]*)<\/loc>/g)]
  const dates = [...entry.matchAll(/<lastmod>([^<]*)<\/lastmod>/g)]
  const url = locations[0]?.[1]
  check(locations.length === 1 && pages.has(url) && !listed.has(url), `Invalid or repeated sitemap URL: ${url}`)
  listed.add(url)
  const date = dates[0]?.[1]
  const timestamp = Date.parse(date)
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(timestamp) &&
    timestamp <= Date.now() && new Date(timestamp).toISOString().slice(0, 10) === date
  check(dates.length === 1 && valid, `${url}: expected one valid, non-future lastmod date`)
  check(date === pages.get(url)?.dateModified, `${url}: sitemap lastmod differs from JSON-LD dateModified`)
}
for (const url of pages.keys()) check(listed.has(url), `Sitemap missing canonical ${url}`)
const robots = fs.readFileSync(path.join(output, "robots.txt"), "utf8")
check(/^Allow: \/$/m.test(robots) && !/^Disallow: \/$/m.test(robots), "robots.txt blocks crawling")
check(robots.includes(`Sitemap: ${absolute("/sitemap.xml")}`), "robots.txt has incorrect sitemap")
check(fs.existsSync(path.join(output, "brand/cadre-social.png")), "Share image absent from export")
for (const [download, source] of [
  ["LICENSE.txt", "../LICENSE"], ["NOTICE.txt", "../NOTICE"],
  ["brand/fonts/OFL.txt", "public/brand/fonts/OFL.txt"],
]) {
  const exported = path.join(output, download)
  check(fs.existsSync(exported) && fs.readFileSync(exported).equals(fs.readFileSync(path.join(root, source))), `Missing or changed notice: ${download}`)
}
const social = fs.readFileSync(path.join(output, "brand/cadre-social.png"))
check(social.readUInt32BE(16) === 1200 && social.readUInt32BE(20) === 630, "Social PNG must be 1200×630")
const notFound = fs.readFileSync(path.join(output, "404.html"), "utf8")
check(/name="robots" content="[^"]*noindex/.test(notFound), "404 must remain noindex")
if (failures.length) throw new Error(`${failures.length} SEO/export failures:\n${failures.slice(0, 40).join("\n")}`)
console.log(`SEO/export check passed: ${pages.size} pages, ${links} internal links, metadata, JSON-LD, sitemap and robots.`)
