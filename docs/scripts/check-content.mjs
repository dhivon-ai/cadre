import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import matter from "gray-matter"
import { toString } from "mdast-util-to-string"
import remarkGfm from "remark-gfm"
import remarkParse from "remark-parse"
import { unified } from "unified"
import { visit } from "unist-util-visit"

const docsRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const repositoryRoot = path.resolve(docsRoot, "..")
const harnessRoot = path.join(repositoryRoot, "harness")
const contentRoot = path.join(docsRoot, "content")
const navigation = readJson(path.join(docsRoot, "navigation.json"))
const expected = new Map()
const markdown = unified().use(remarkParse).use(remarkGfm)

for (const [sectionOrder, group] of navigation.entries()) {
  for (const [navOrder, slug] of group.slugs.entries()) {
    if (expected.has(slug)) fail(`Duplicate navigation slug: ${slug}`)
    expected.set(slug, { section: group.section, sectionOrder, navOrder })
  }
}

const files = fs.readdirSync(contentRoot).filter((file) => file.endsWith(".md")).sort()
const docs = new Map()
const orders = new Map()
const titles = new Set()
const descriptions = new Set()

for (const file of files) {
  const slug = file.replace(/\.md$/, "")
  const source = fs.readFileSync(path.join(contentRoot, file), "utf8")
  const parsed = matter(source)
  const position = expected.get(slug)

  if (!position) fail(`${file}: missing from navigation.json`)
  for (const key of ["title", "description", "section", "order", "lastModified"]) {
    if (parsed.data[key] === undefined || parsed.data[key] === "") {
      fail(`${file}: missing frontmatter field ${key}`)
    }
  }
  const date = parsed.data.lastModified
  const timestamp = Date.parse(date)
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(timestamp) || timestamp > Date.now() ||
      new Date(timestamp).toISOString().slice(0, 10) !== date) {
    fail(`${file}: lastModified must be a valid, non-future quoted YYYY-MM-DD date`)
  }
  if (parsed.data.section !== position.section) {
    fail(`${file}: section ${parsed.data.section} does not match navigation section ${position.section}`)
  }
  if (!Number.isInteger(parsed.data.order)) fail(`${file}: order must be an integer`)
  if (orders.has(parsed.data.order)) {
    fail(`${file}: duplicate order ${parsed.data.order} also used by ${orders.get(parsed.data.order)}`)
  }
  orders.set(parsed.data.order, file)

  for (const [key, seen] of [["title", titles], ["description", descriptions]]) {
    const value = parsed.data[key]
    if (typeof value !== "string" || !value.trim()) fail(`${file}: ${key} must be nonempty text`)
    if (seen.has(value)) fail(`${file}: duplicate ${key}`)
    seen.add(value)
  }
  const tree = markdown.parse(parsed.content)
  checkHeadings(file, tree)
  docs.set(slug, { file, content: parsed.content, tree })
}

for (const slug of expected.keys()) {
  if (!docs.has(slug)) fail(`navigation.json: missing content/${slug}.md`)
}
if (docs.size !== expected.size) {
  fail(`Navigation has ${expected.size} entries but content has ${docs.size} pages`)
}

for (const doc of docs.values()) checkLinks(doc, docs)
checkWorkflowCoverage(docs)
checkMcpCoverage(docs)
checkReleaseVersion(docs)
checkCurrentModel(docs)

console.log(`Content check passed: ${docs.size} pages, ${orders.size} unique orders.`)

function checkHeadings(file, tree) {
  const seen = new Set()
  let currentParent = "root"
  let titles = 0
  visit(tree, "heading", (node) => {
    const level = node.depth
    if (level === 1 && toString(node).trim()) titles += 1
    if (level !== 2 && level !== 3) return
    const id = slugify(toString(node))
    if (level === 2) currentParent = id
    const scoped = level === 2 ? `root/${id}` : `${currentParent}/${id}`
    if (seen.has(scoped)) fail(`${file}: duplicate heading in the same section: ${toString(node)}`)
    seen.add(scoped)
  })
  if (titles !== 1) fail(`${file}: expected one top-level title`)
}

function checkLinks(doc, docsBySlug) {
  // Parse links as the renderer does so fenced diffs never count as guide links.
  const publicDownloads = new Set(["/LICENSE.txt", "/NOTICE.txt", "/brand/fonts/OFL.txt"])
  visit(doc.tree, ["link", "definition"], ({ url: raw }) => {
    if (!raw || raw.startsWith("#") || /^(https?:|mailto:)/.test(raw)) return
    const target = raw.split("#")[0].split("?")[0]
    if (!target) return
    const slug = target.replace(/^\//, "").replace(/\.md$/, "").replace(/\/$/, "")
    if (!slug) return
    if (publicDownloads.has(target) && fs.existsSync(path.join(docsRoot, "public", target))) return
    if (!docsBySlug.has(slug)) fail(`${doc.file}: broken internal link ${raw}`)
  })
}

function checkWorkflowCoverage(docsBySlug) {
  const skillRoot = path.join(harnessRoot, "skills")
  const workflows = fs.readdirSync(skillRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(skillRoot, entry.name, "SKILL.md")))
    .map((entry) => entry.name)
    .sort()
  const reference = docsBySlug.get("workflow-reference")?.content ?? ""

  if (workflows.length !== 10 || workflows.includes("quick") || !workflows.includes("start")) {
    fail(`Expected ten standalone skills including Start, found ${workflows.length}: ${workflows.join(", ")}`)
  }
  for (const doc of docsBySlug.values()) {
    if (doc.file === "release-notes.md") continue
    if (/(?:[$/]cadre:quick|\/cadre-quick|\$quick)(?![\w-])/.test(doc.content)) {
      fail(`${doc.file}: use Start for bounded work`)
    }
  }
  for (const workflow of workflows) {
    if (!reference.includes(`## ${workflow}\n`)) {
      fail(`workflow-reference.md: missing ${workflow}`)
    }
  }
}

function checkMcpCoverage(docsBySlug) {
  const source = fs.readFileSync(path.join(harnessRoot, "src/mcp/tool-names.ts"), "utf8")
  const catalog = source.match(/CADRE_MCP_TOOLS = \{([\s\S]*?)\n\}/)?.[1] ?? ""
  const tools = [...catalog.matchAll(/:\s*"([a-z_]+)"/g)].map((match) => match[1])
  const reference = docsBySlug.get("mcp-reference")?.content ?? ""

  if (tools.length !== 21) {
    fail(`Expected 21 current MCP tools, found ${tools.length}`)
  }
  for (const tool of tools) {
    if (!reference.includes(`## ${tool}\n`)) {
      fail(`mcp-reference.md: missing ${tool}`)
    }
  }
  for (const [, heading] of reference.matchAll(/^## ([a-z]+_[a-z_]+)$/gm)) {
    if (!tools.includes(heading)) fail(`mcp-reference.md: undocumented or retired tool ${heading}`)
  }
  const packageReadme = fs.readFileSync(path.join(harnessRoot, "README.md"), "utf8")
  const mcpSection = packageReadme.split("## MCP capabilities\n")[1]?.split(/^## /m)[0] ?? ""
  const documented = [...mcpSection.matchAll(/^\| `([a-z_]+)` \|/gm)]
    .map((match) => match[1])
  if (documented.length !== tools.length || new Set(documented).size !== tools.length ||
      tools.some((tool) => !documented.includes(tool))) {
    fail("harness/README.md: MCP table must match the runtime tool catalog")
  }
}

function checkReleaseVersion(docsBySlug) {
  const packageVersion = readJson(path.join(harnessRoot, "package.json")).version
  const runtimeSource = fs.readFileSync(path.join(harnessRoot, "src/domain/version.ts"), "utf8")
  const runtimeVersion = runtimeSource.match(/CADRE_RUNTIME_VERSION = "([^"]+)"/)?.[1]
  const docsVersion = readJson(path.join(docsRoot, "package.json")).version
  const notes = docsBySlug.get("release-notes")?.content ?? ""

  if (packageVersion !== runtimeVersion || packageVersion !== docsVersion) {
    fail(`Version mismatch: package=${packageVersion}, runtime=${runtimeVersion}, docs=${docsVersion}`)
  }
  if (!notes.includes(`## ${packageVersion} -`)) {
    fail(`release-notes.md: missing current version ${packageVersion}`)
  }
}

function checkCurrentModel(docsBySlug) {
  requireText(docsBySlug, "overview", ".cadre/")
  requireText(docsBySlug, "getting-started", "cadre-ai install")
  requireText(docsBySlug, "getting-started", "enabledMcpjsonServers")
  requireText(docsBySlug, "getting-started", "mcp__cadre__*")
  requireText(docsBySlug, "getting-started", "mcp:cadre:<tool>")
  requireText(docsBySlug, "getting-started", "--target zed")
  requireText(docsBySlug, "getting-started", "--target antigravity")
  requireText(docsBySlug, "getting-started", "cadre-ai update --check")
  requireText(docsBySlug, "getting-started", "cadre-ai list")
  requireText(docsBySlug, "getting-started", "Zed Agent support is stable")
  requireText(docsBySlug, "mcp-reference", "planValidations")
  requireText(docsBySlug, "mcp-reference", "staged_track_candidate")
  for (const workflow of ["create", "start", "implement", "review", "refresh"]) {
    requireText(docsBySlug, "quickstart", `$cadre:${workflow}`)
    requireText(docsBySlug, "quickstart", `/cadre:${workflow}`)
    requireText(docsBySlug, "quickstart", `/cadre-${workflow}`)
  }
  requireText(docsBySlug, "team-and-polyrepo", "Coming Soon")

  const liveEntryPoints = ["overview", "getting-started", "quickstart"]
    .map((slug) => docsBySlug.get(slug)?.content ?? "")
    .join("\n")
  for (const retired of ["$cadre:setup", "/cadre:setup", "cadre install", "cadre/newtrack"]) {
    if (liveEntryPoints.includes(retired)) {
      fail(`Start Here pages contain retired current-usage text: ${retired}`)
    }
  }
}

function requireText(docsBySlug, slug, text) {
  if (!(docsBySlug.get(slug)?.content ?? "").includes(text)) {
    fail(`${slug}.md: missing required current-model text ${text}`)
  }
}

function slugify(value) {
  return value.toLowerCase().replace(/[^a-z0-9\s-]/g, "").trim().replace(/\s+/g, "-")
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"))
}

function fail(message) {
  throw new Error(message)
}
