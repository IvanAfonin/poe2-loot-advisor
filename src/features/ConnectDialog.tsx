import { Bot, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { errorText, isDesktop, mcpProgram } from "@/lib/backend";

/** Explains how to let an AI app edit the filter and work with the copied items. */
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
            <DialogTitle>Connect an AI app</DialogTitle>
            <DialogDescription>
              Then ask it things like “hide cheap runes”, “what should I sell first?” or “mark the belt as sold for 2 divine”.
              Changes show here right away, and you can undo them.
            </DialogDescription>
          </DialogHeader>
          <Snippet title="Claude Code" hint="Run this in a terminal." text={`claude mcp add --scope user poe2-loot-advisor -- "${program}" --mcp`} />
          <Snippet
            title="Claude Desktop, Cursor and others"
            hint="In Claude Desktop, open Settings, Developer, Edit Config. Add this to that file, then quit and restart Claude."
            text={JSON.stringify({ mcpServers: { "poe2-loot-advisor": { command: program, args: ["--mcp"] } } }, null, 2)}
          />
          <p className="text-sm text-muted-foreground">
            It can change your filter and builds, read the items you copied, and update your sell list. It can’t control the
            game or see anything you haven’t copied. What it reads is sent to that AI service.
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
