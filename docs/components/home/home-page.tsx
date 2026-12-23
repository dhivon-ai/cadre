import Link from "next/link"
import { ArrowRightIcon } from "lucide-react"
import { WorkflowVisual } from "@/components/home/workflow-visual"
import { CodeBlock } from "@/components/code-block"
import { REPOSITORY_URL, SITE_DESCRIPTION } from "@/lib/seo"
import { version } from "../../package.json"
import { SiteHeader } from "@/components/site-header"
import { SiteFooter } from "@/components/site-footer"
import { Button } from "@/components/ui/button"
import type { DocMeta } from "@/lib/docs"

const tasks = [
  {
    title: "Install for your client",
    description: "Connect your agent to Cadre and verify the installation.",
    href: "/getting-started",
    action: "Install Cadre",
  },
  {
    title: "Fix a README link",
    description:
      "Ask Start to repair the link. Check the target, review the diff and inspect the local commit.",
    href: "/quickstart#a-bounded-change-with-quick",
    action: "Try Quick mode",
  },
  {
    title: "Plan a migration",
    description:
      "Switch project IDs to UUIDs while keeping old report links working.",
    href: "/workflows#migrate-project-ids",
    action: "Start a track",
  },
  {
    title: "Resume interrupted work",
    description:
      "Use Status to find the last checkpoint and see what still needs approval.",
    href: "/operations",
    action: "Recover a session",
  },
]

export function HomePage({ docs }: { docs: DocMeta[] }) {
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader docs={docs} />
      <main id="main-content" tabIndex={-1}>
        <section className="site-width grid grid-cols-1 items-center gap-10 py-7 sm:py-12 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
          <div className="min-w-0">
            <p className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-semibold text-cadre-teal">
              <Link
                className="site-link rounded-md bg-cadre-teal-soft px-2 py-1"
                href="/release-notes"
                aria-label={`Cadre ${version} release notes`}
              >
                Cadre {version}
              </Link>
              Measure twice, code once.
            </p>
            <h1 className="max-w-3xl text-[clamp(2.25rem,4.6vw,4.5rem)] leading-[1.08] font-[750] tracking-[-0.045em] text-balance">
              Spec-driven development for AI coding agents
            </h1>
            <p className="mt-4 max-w-xl leading-6 text-muted-foreground sm:mt-6 sm:text-lg sm:leading-8">
              {SITE_DESCRIPTION}
            </p>
            <p className="mt-3 max-w-xl leading-6 text-muted-foreground sm:leading-7">
              Review a verified Git diff for a small fix. For a migration,
              resume from the approved plan and checkpoints saved in your
              repository.
            </p>
            <div className="mt-5 max-w-xl rounded-xl border bg-muted/45 shadow-xs [&_.docs-code-copy]:size-11 [&_pre]:py-4 [&_pre]:pr-15 [&_pre]:pl-3">
              <CodeBlock
                code={"npm install -g cadre-ai\ncadre-ai install"}
                className="language-shell block overflow-x-auto text-sm leading-6"
              />
            </div>
            <div className="mt-4 flex flex-wrap gap-3 sm:mt-6">
              <Button
                className="h-12 flex-1 px-3 sm:h-13 sm:flex-none sm:px-6 sm:text-base"
                render={<Link href="/getting-started" />}
              >
                Get started <ArrowRightIcon />
              </Button>
              <Button
                className="h-12 flex-1 px-3 sm:h-13 sm:flex-none sm:px-6 sm:text-base"
                variant="outline"
                render={<a href={REPOSITORY_URL} />}
              >
                View on GitHub
              </Button>
            </div>
            <div className="mt-4 flex flex-wrap gap-x-5 text-sm font-semibold text-cadre-teal">
              <Link className="site-link py-2" href="/quickstart">
                Try your first fix
              </Link>
              <Link className="site-link py-2" href="/workflows">
                Compare workflows
              </Link>
              <Link className="site-link py-2" href="/capabilities">
                Supported clients
              </Link>
            </div>
          </div>
          <WorkflowVisual />
        </section>

        <section className="border-y bg-muted/50" aria-labelledby="pending-decisions-title">
          <div className="site-width py-12 lg:py-16">
            <p className="mb-3 text-sm font-semibold text-cadre-teal">
              Installation and updates
            </p>
            <h2
              id="pending-decisions-title"
              className="text-3xl font-semibold tracking-tight"
            >
              Keep Cadre current across your clients.
            </h2>
            <p className="mt-4 max-w-3xl leading-7 text-muted-foreground">
              Cadre checks npm daily while you work. When a new version is
              available, you choose when to upgrade.
            </p>
            <div className="mt-8 grid gap-8 md:grid-cols-3">
              {[
                [
                  "Reload your client",
                  "After installation, reload your coding agent and check that it can find the Cadre skills and MCP server.",
                  "/getting-started#reload-the-client",
                ],
                [
                  "Check your installations",
                  "Run cadre-ai list to see which clients are installed, uninstalled, or untracked.",
                  "/getting-started#managing-installed-clients",
                ],
                [
                  "Update installed clients",
                  "Run cadre-ai update to install a newer release and refresh older integrations.",
                  "/getting-started#update",
                ],
              ].map(([title, description, href]) => (
                <div key={href} className="border-t pt-5">
                  <h3 className="text-xl font-semibold">
                    <Link className="site-link" href={href}>
                      {title}
                    </Link>
                  </h3>
                  <p className="mt-3 leading-7 text-muted-foreground">
                    {description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="site-width site-section">
          <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
            <div>
              <p className="mb-4 text-sm font-semibold text-cadre-teal">
                Your next step
              </p>
              <h2 className="site-heading">
                Start with
                <br />
                your task.
              </h2>
              <p className="mt-6 max-w-sm text-lg leading-8 text-muted-foreground">
                Use Start for a new request or a checkpoint. Ask for Track directly when you want a plan.
              </p>
              <Link
                href="/overview"
                className="site-link mt-5 inline-flex items-center gap-2 font-semibold text-cadre-teal"
              >
                Browse all guides <ArrowRightIcon className="size-4" />
              </Link>
            </div>
            <div>
              {tasks.map((task, index) => (
                <Link
                  key={task.href}
                  href={task.href}
                  className="group flex gap-5 border-t py-7 last:border-b"
                >
                  <span className="pt-1 text-sm text-cadre-teal">
                    0{index + 1}
                  </span>
                  <div className="flex-1">
                    <h3 className="text-xl font-semibold underline-offset-4 group-hover:underline">
                      {task.title}
                    </h3>
                    <p className="mt-2 leading-7 text-muted-foreground">
                      {task.description}
                    </p>
                    <p className="mt-4 flex items-center gap-2 text-sm font-semibold">
                      {task.action}
                      <ArrowRightIcon className="size-4" aria-hidden="true" />
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section className="border-t bg-muted/50">
          <div className="site-width site-section grid gap-12 lg:grid-cols-2 lg:gap-24">
            <div>
              <p className="mb-4 text-sm font-semibold text-cadre-teal">
                Current capabilities
              </p>
              <h2 className="site-heading">
                Built around
                <br />
                approved work.
              </h2>
              <p className="mt-6 text-lg leading-8 text-muted-foreground">
                Your coding agent provides the model. When your client supports
                parallel workers, Cadre can run independent tasks in isolated
                Git worktrees within one repository.{" "}
                <Link className="site-link font-semibold" href="/how-cadre-works">
                  See how Cadre works
                </Link>.
              </p>
              <p className="mt-4 leading-7 text-muted-foreground">
                Cadre 4.4.0 introduced experiment tracks for ideas you want to build and measure.
                New projects include them. Existing projects can adopt them
                through an approved Refresh.
              </p>
              <Link
                className="site-link mt-6 inline-flex items-center gap-2 font-semibold"
                href="/release-notes"
              >
                Read the release notes <ArrowRightIcon className="size-4" />
              </Link>
            </div>
            <div className="lg:border-l lg:pl-12">
              <p className="mb-4 text-sm font-semibold text-muted-foreground">
                Roadmap · Coming soon
              </p>
              <h2 className="text-3xl leading-tight font-semibold tracking-tight">
                More ways to coordinate.
              </h2>
              <p className="mt-6 text-lg leading-8 text-muted-foreground">
                GitHub and GitLab coordination, a reusable knowledge base, and
                polyrepo support are planned. Each will be independently opt-in
                and disabled by default.
              </p>
              <p className="mt-4 leading-7 text-muted-foreground">
                These are future capabilities. Current Cadre workflows operate
                on the local repository and its approved project state.
              </p>
              <Link
                className="site-link mt-6 inline-flex items-center gap-2 font-semibold"
                href="/team-and-polyrepo"
              >
                Explore the roadmap <ArrowRightIcon className="size-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}
