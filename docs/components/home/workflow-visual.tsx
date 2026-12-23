import {
  ArrowDownIcon,
  NetworkIcon,
  PencilRulerIcon,
  RefreshCwIcon,
  ZapIcon,
} from "lucide-react"

export function WorkflowVisual() {
  return (
    <figure
      aria-label="How Cadre takes a request from project setup to approved changes"
      className="rounded-lg border bg-card p-5 sm:p-6"
    >
      <div className="flex items-center gap-3 border-b pb-5">
        <PencilRulerIcon
          className="size-5 shrink-0 text-cadre-teal"
          aria-hidden="true"
        />
        <div>
          <p className="font-semibold">Create</p>
          <p className="mt-1 text-sm leading-5 text-muted-foreground">
            Approve the project goals, coding rules and workflow.
          </p>
        </div>
      </div>
      <div className="flex justify-center py-2">
        <ArrowDownIcon
          className="size-4 text-muted-foreground"
          aria-hidden="true"
        />
      </div>
      <div className="mb-3 rounded-md border bg-cadre-teal-soft p-4 text-center">
        <p className="font-semibold">Start</p>
        <p className="mt-1 text-sm leading-5">
          Resume a checkpoint or choose a mode based on scope and risk.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-md border p-4">
          <p className="flex items-center gap-2 font-semibold">
            <ZapIcon className="size-5 shrink-0 text-cadre-teal" aria-hidden="true" />
            Quick mode
          </p>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Check the diff and test results for a small fix. Approve one local
            Git commit.
          </p>
        </div>
        <div className="rounded-md border p-4">
          <p className="flex items-center gap-2 font-semibold">
            <NetworkIcon className="size-5 shrink-0 text-cadre-teal" aria-hidden="true" />
            Track mode
          </p>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Approve a spec and plan, plus a design for complex work. Review
            the implementation.
          </p>
        </div>
      </div>
      <div className="flex justify-center py-2">
        <ArrowDownIcon className="size-4 text-muted-foreground" aria-hidden="true" />
      </div>
      <div className="rounded-md border bg-cadre-teal-soft p-4">
        <div className="flex items-center gap-2">
          <RefreshCwIcon className="size-5" aria-hidden="true" />
          <p className="font-semibold">Refresh</p>
        </div>
        <p className="mt-2 text-sm leading-6">
          Save what you learned in the project guidelines and archive completed
          work with your approval.
        </p>
      </div>
      <figcaption className="mt-4 text-xs leading-5 text-muted-foreground">
        Ten commands · Two delivery modes through Start
      </figcaption>
    </figure>
  )
}
