import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { openLink } from "@/lib/backend";
import { BUILDS, LADDER } from "@/lib/builds";
import { STATS, type StatKey } from "@/lib/item/stats";

export function BuildsPage({ selected, onChange }: { selected: string[]; onChange: (ids: string[]) => void }) {
  const toggle = (id: string, on: boolean) => onChange(on ? [...selected, id] : selected.filter((other) => other !== id));
  const all = selected.length === BUILDS.length;

  return (
    <ScrollArea className="h-full">
      <div className="mx-auto max-w-3xl space-y-4 p-6">
        <header className="flex items-end justify-between gap-6">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold">Builds to keep items for</h2>
            <p className="text-muted-foreground">
              Turn on builds you play or might try. Items that fit them say Keep instead of Trade or Skip.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => onChange(all ? [] : BUILDS.map((build) => build.id))}>
            {all ? "Turn all off" : "Turn all on"}
          </Button>
        </header>
        <ul className="divide-y rounded-lg bg-card">
          {BUILDS.map((build) => (
            <li key={build.id} className="grid grid-cols-[auto_1fr_auto] gap-x-3 p-4">
              <Checkbox
                id={build.id}
                className="mt-0.5"
                checked={selected.includes(build.id)}
                onCheckedChange={(on) => toggle(build.id, on === true)}
              />
              <div className="space-y-1">
                <Label htmlFor={build.id} className="text-base">
                  {build.ascendancy} <span className="font-normal text-muted-foreground">{build.name}</span>
                </Label>
                <p className="text-sm">{build.summary}</p>
                <p className="text-sm text-muted-foreground">
                  Looks for {(Object.keys(build.stats) as StatKey[]).map((key) => STATS[key].label.toLowerCase()).join(", ")}.
                </p>
                {build.uniques.length > 0 && <p className="text-sm text-rarity-unique">{build.uniques.join(", ")}</p>}
                {build.guide.note && <p className="text-sm text-muted-foreground">{build.guide.note}</p>}
              </div>
              <div className="flex flex-col items-end gap-1">
                <span className="tabular-nums">{build.share.toFixed(1)}%</span>
                <Button variant="link" size="sm" className="px-0" onClick={() => openLink(build.guide.url)}>
                  {build.guide.label} <ExternalLink />
                </Button>
              </div>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">
          The percentage is how many level 90+ softcore trade characters play that ascendancy, as of {LADDER.date}.{" "}
          <Button variant="link" className="h-auto p-0" onClick={() => openLink(LADDER.source)}>See the source</Button>
        </p>
      </div>
    </ScrollArea>
  );
}
