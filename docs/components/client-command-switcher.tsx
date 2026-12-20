"use client"

import { CodeBlock } from "@/components/code-block"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

type ClientCommands = {
  codex: string
  claude: string
  zed?: string
  antigravity?: string
}

export function ClientCommandSwitcher({ commands }: { commands: ClientCommands }) {
  // Both adapters use /cadre-* inside the agent. Their installer commands differ.
  const shared = commands.zed?.split("\n").every((line) => line.startsWith("/cadre-"))
  const clients = [
    { id: "codex", label: "Codex", code: commands.codex },
    { id: "claude", label: "Claude Code", code: commands.claude },
    { id: "zed", label: "Zed Agent", code: commands.zed },
    {
      id: "antigravity",
      label: "Antigravity",
      code: commands.antigravity ?? (shared ? commands.zed : undefined),
    },
  ]
  return (
    <Tabs defaultValue="codex" className="gap-3">
      <TabsList aria-label="Choose coding client" className="h-auto max-w-full flex-wrap group-data-horizontal/tabs:h-auto">
        {clients.map(({ id, label, code }) =>
          code ? <TabsTrigger key={id} value={id} className="h-8">{label}</TabsTrigger> : null
        )}
      </TabsList>
      {clients.map(({ id, code }) =>
        code ? (
          <TabsContent key={id} value={id}>
            <CodeBlock code={code} className="language-shell" syntax="cadre-command" />
          </TabsContent>
        ) : null
      )}
    </Tabs>
  )
}
