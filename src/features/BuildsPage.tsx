import { ExternalLink, Pencil, Plus, X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { BuildDialog } from "@/features/BuildDialog";
import { openLink } from "@/lib/backend";
import { type Build, BUILDS, fromOwn, LADDER, type OwnBuild } from "@/lib/builds";
import type { Recipe } from "@/lib/filter/recipe";
import { STATS, type StatKey } from "@/lib/item/stats";

export function BuildsPage({ recipe, onChange }: { recipe: Recipe; onChange: (change: Partial<Recipe>) => void }) {
  const { builds: selected, ownBuilds } = recipe;
  const toggle = (id: string, on: boolean) => onChange({ builds: on ? [...selected, id] : selected.filter((other) => other !== id) });
  const ownSelected = selected.filter((id) => ownBuilds.some((build) => build.id === id));
  const all = BUILDS.every((build) => selected.includes(build.id));
  const save = (build: OwnBuild) => {
    const known = ownBuilds.some((other) => other.id === build.id);
    onChange(
      known
        ? { ownBuilds: ownBuilds.map((other) => (other.id === build.id ? build : other)) }
        : { ownBuilds: [...ownBuilds, build], builds: [...selected, build.id] },
    );
  };

  return (
    <ScrollArea className="h-full">
      <div className="relative mx-auto max-w-3xl space-y-8 p-6">
        <header className="space-y-1">
          <h2 className="text-xl font-semibold">Builds to keep items for</h2>
          <p className="text-muted-foreground">
            Turn on builds you play or might try. Items that fit them say Keep instead of Trade or Skip.
          </p>
        </header>

        <section className="space-y-3">
          <div className="flex items-center justify-between gap-6">
            <h3 className="text-lg font-semibold">Your builds</h3>
            <BuildDialog taken={ownBuilds.map(({ id }) => id)} onSave={save}>
              <Button variant="outline" size="sm"><Plus /> Add a build</Button>
            </BuildDialog>
          </div>
          {ownBuilds.length === 0 ? (
            <p className="text-muted-foreground">Playing something else? Paste a guide or pick the stats you need.</p>
          ) : (
            <ul className="divide-y rounded-lg bg-card">
              {ownBuilds.map((own) => (
                <BuildRow key={own.id} build={fromOwn(own)} checked={selected.includes(own.id)} onToggle={(on) => toggle(own.id, on)}>
                  <div className="flex">
                    <BuildDialog build={own} taken={[]} onSave={save}>
                      <Button variant="ghost" size="icon" aria-label={`Edit ${own.name}`}><Pencil /></Button>
                    </BuildDialog>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${own.name}`}
                      onClick={() => onChange({ ownBuilds: ownBuilds.filter(({ id }) => id !== own.id), builds: selected.filter((id) => id !== own.id) })}
                    >
                      <X />
                    </Button>
                  </div>
                </BuildRow>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between gap-6">
            <h3 className="text-lg font-semibold">Popular builds</h3>
            <Button variant="outline" size="sm" onClick={() => onChange({ builds: all ? ownSelected : [...BUILDS.map(({ id }) => id), ...ownSelected] })}>
              {all ? "Turn all off" : "Turn all on"}
            </Button>
          </div>
          <ul className="divide-y rounded-lg bg-card">
            {BUILDS.map((build) => (
              <BuildRow key={build.id} build={build} checked={selected.includes(build.id)} onToggle={(on) => toggle(build.id, on)}>
                {build.share !== undefined && <span className="tabular-nums">{build.share.toFixed(1)}%</span>}
                {build.guide && (
                  <Button variant="link" size="sm" className="px-0" onClick={() => openLink(build.guide!.url)}>
                    {build.guide.label} <ExternalLink />
                  </Button>
                )}
              </BuildRow>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">
            The percentage is how many level 90+ softcore trade characters play that ascendancy, as of {LADDER.date}.{" "}
            <Button variant="link" className="h-auto p-0" onClick={() => openLink(LADDER.source)}>See the source</Button>
          </p>
        </section>
      </div>
    </ScrollArea>
  );
}

function BuildRow({ build, checked, onToggle, children }: { build: Build; checked: boolean; onToggle: (on: boolean) => void; children: ReactNode }) {
  const stats = Object.keys(build.stats) as StatKey[];
  return (
    <li className="grid grid-cols-[auto_1fr_auto] gap-x-3 p-4">
      <Checkbox id={build.id} className="mt-0.5" checked={checked} onCheckedChange={(on) => onToggle(on === true)} />
      <div className="space-y-1">
        <Label htmlFor={build.id} className="text-base">
          {build.ascendancy ? <>{build.ascendancy} <span className="font-normal text-muted-foreground">{build.name}</span></> : build.name}
        </Label>
        <p className="text-sm">{build.summary}</p>
        {stats.length > 0 && (
          <p className="text-sm text-muted-foreground">Looks for {stats.map((key) => STATS[key].label.toLowerCase()).join(", ")}.</p>
        )}
        {build.uniques.length > 0 && <p className="text-sm text-rarity-unique">{build.uniques.join(", ")}</p>}
        {build.guide?.note && <p className="text-sm text-muted-foreground">{build.guide.note}</p>}
      </div>
      <div className="flex flex-col items-end gap-1">{children}</div>
    </li>
  );
}
