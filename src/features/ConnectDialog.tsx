import { Bot, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { errorText, isDesktop, mcpProgram } from "@/lib/backend";

/** Explains how to let an AI app edit the filter. */
export function ConnectDialog() {
  const [program, setProgram] = useState<string | null>(null);
  useEffect(() => {
    if (isDesktop) mcpProgram().then(setProgram, (error) => toast.error(errorText(error)));
  }, []);

  return (
    <Dialog>
      <DialogTrigger asChild><Button variant="outline" disabled={!program}><Bot /> Connect an AI app</Button></DialogTrigger>
      {program && (
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Let an AI app edit this filter</DialogTitle>
            <DialogDescription>
              Then ask it things like “hide cheap runes” or “only show gear for my Ice Shot build”. Changes show here right
              away, and you can undo them.
            </DialogDescription>
          </DialogHeader>
          <Snippet title="Claude Code" hint="Run this in a terminal." text={`claude mcp add --scope user poe2-loot-filter -- "${program}" --mcp`} />
          <Snippet
            title="Claude Desktop, Cursor and others"
            hint="Add this to the app’s MCP settings file, then restart the app."
            text={JSON.stringify({ mcpServers: { "poe2-loot-filter": { command: program, args: ["--mcp"] } } }, null, 2)}
          />
          <p className="text-sm text-muted-foreground">
            The AI app can read and change this filter only. It can’t see your items or control the game.
          </p>
        </DialogContent>
      )}
    </Dialog>
  );
}

function Snippet({ title, hint, text }: { title: string; hint: string; text: string }) {
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => toast.success("Copied"),
      () => toast.error("Couldn’t copy. Select the text instead."),
    );
  return (
    <section className="min-w-0 space-y-2">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h3 className="font-semibold">{title}</h3>
          <p className="text-sm text-muted-foreground">{hint}</p>
        </div>
        <Button size="sm" variant="outline" onClick={copy}><Copy /> Copy</Button>
      </div>
      <pre className="rounded-md bg-background p-3 font-mono text-xs break-all whitespace-pre-wrap select-text">{text}</pre>
    </section>
  );
}
