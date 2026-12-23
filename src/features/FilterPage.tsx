import { useState } from "react";
import { toast } from "sonner";
import { NumberField } from "@/components/NumberField";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { errorText, isDesktop, saveFilter } from "@/lib/backend";
import type { Build } from "@/lib/builds";
import { type GeneratedFilter, generateFilter, STRICTNESS, type Strictness } from "@/lib/filter/generate";
import { economyVersion } from "@/lib/gameData";
import type { PriceBook } from "@/lib/prices";
import type { Settings } from "@/lib/settings";

const FILTERS = import.meta.glob<string>("@/assets/filters/*.filter", { query: "?raw", import: "default" });

async function loadBase(strictness: Strictness): Promise<string> {
  const load = FILTERS[`/src/assets/filters/${strictness}.filter`];
  if (!load) throw new Error(`The ${strictness} filter is missing from this build.`);
  return load();
}

interface Props {
  settings: Settings;
  builds: Build[];
  prices: PriceBook | null;
  onChange: (change: Partial<Settings>) => void;
}

export function FilterPage({ settings, builds, prices, onChange }: Props) {
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ path: string; filter: GeneratedFilter } | null>(null);
  const strictness = STRICTNESS.find(({ id }) => id === settings.strictness) ?? STRICTNESS[2];

  const save = async () => {
    setSaving(true);
    try {
      const filter = generateFilter(
        await loadBase(strictness.id),
        { strictness: strictness.id, highlightAt: settings.highlightAt, minItemLevel: settings.minItemLevel, builds, prices },
        new Date(),
      );
      setSaved({ path: await saveFilter(settings.filterName, filter.text), filter });
    } catch (error) {
      setSaved(null);
      toast.error(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollArea className="h-full">
      <div className="mx-auto max-w-2xl space-y-6 p-6">
        <header className="space-y-1">
          <h2 className="text-xl font-semibold">Make a loot filter</h2>
          <p className="text-muted-foreground">
            Highlights valuable drops and gear for your builds. NeverSink’s filter ({economyVersion}) handles everything else.
          </p>
        </header>

        <div className="space-y-5 rounded-lg bg-card p-5">
          <div className="space-y-1.5">
            <Label htmlFor="strictness">How much to hide</Label>
            <Select value={strictness.id} onValueChange={(value) => onChange({ strictness: value as Strictness })}>
              <SelectTrigger id="strictness" className="w-56"><SelectValue /></SelectTrigger>
              <SelectContent>
                {STRICTNESS.map(({ id, label }) => <SelectItem key={id} value={id}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-sm text-muted-foreground">{strictness.hint}</p>
          </div>
          <NumberField
            id="highlight-at"
            label="Highlight drops worth at least"
            unit="exalted"
            min={0.01}
            value={settings.highlightAt}
            onChange={(highlightAt) => onChange({ highlightAt })}
          />
          <NumberField
            id="min-item-level"
            label="Highlight rare build gear from item level"
            min={1}
            max={100}
            hint={builds.length === 0 ? "No builds are turned on, so no build gear is highlighted." : `For ${builds.length} ${builds.length === 1 ? "build" : "builds"}. Change them on the Builds tab.`}
            value={settings.minItemLevel}
            onChange={(minItemLevel) => onChange({ minItemLevel })}
          />
          <div className="space-y-1.5">
            <Label htmlFor="filter-name">Filter name</Label>
            <Input id="filter-name" className="w-56" value={settings.filterName} maxLength={60} onChange={(event) => onChange({ filterName: event.target.value })} />
          </div>
          <Button onClick={save} disabled={saving || !isDesktop || !settings.filterName.trim()}>
            {saving ? "Saving…" : "Save filter"}
          </Button>
          {!isDesktop && <p className="text-sm text-muted-foreground">Saving needs the desktop app.</p>}
          {!prices && <p className="text-sm text-muted-foreground">Prices aren’t loaded, so the filter will highlight build gear only.</p>}
        </div>

        {saved && (
          <Alert>
            <AlertTitle>Filter saved</AlertTitle>
            <AlertDescription className="space-y-2">
              <p className="font-mono text-xs break-all">{saved.path}</p>
              <p>In the game, open Options, find the item filter list and pick “{settings.filterName}”. If it was already on, press the reload button next to it.</p>
              <p>
                It highlights {saved.filter.valuable.length} valuable items, {saved.filter.valuableUniqueBases.length} bases with
                valuable uniques and {saved.filter.buildUniqueBases.length} more unique bases for your builds.
              </p>
            </AlertDescription>
          </Alert>
        )}
      </div>
    </ScrollArea>
  );
}
