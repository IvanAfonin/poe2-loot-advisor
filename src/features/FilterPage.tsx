import { Check, Plus, RefreshCw, X } from "lucide-react";
import { type FormEvent, type ReactNode, useId, useMemo, useState } from "react";
import { toast } from "sonner";
import { NumberField } from "@/components/NumberField";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ConnectDialog } from "@/features/ConnectDialog";
import { FilterPreview } from "@/features/FilterPreview";
import type { GameFilter } from "@/hooks/useGameFilter";
import { isDesktop } from "@/lib/backend";
import { type Build, BUILDS, fromOwn } from "@/lib/builds";
import {
  currentStage,
  describeRule,
  itemRule,
  nextRuleId,
  type Recipe,
  RESOURCES,
  type Rule,
  type RuleAction,
  STAGES,
  STRICTNESS,
  type Strictness,
  type Visibility,
} from "@/lib/filter/recipe";
import { filterNames } from "@/lib/gameData";

/** The chosen option in a row of three. */
const CHOICE = "data-[state=on]:bg-selected data-[state=on]:text-selected-foreground";

interface Props {
  recipe: Recipe;
  builds: Build[];
  gameFilter: GameFilter;
  hasPrices: boolean;
  onChange: (change: Partial<Recipe>) => void;
}

export function FilterPage({ recipe, builds, gameFilter, hasPrices, onChange }: Props) {
  const strictness = STRICTNESS.find(({ id }) => id === recipe.strictness)!;
  const toggleBuild = (id: string) =>
    onChange({ builds: recipe.builds.includes(id) ? recipe.builds.filter((other) => other !== id) : [...recipe.builds, id] });

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] grid-cols-[minmax(24rem,3fr)_minmax(18rem,2fr)] divide-x">
        <ScrollArea className="min-h-0">
          {/* "relative" keeps the select's hidden form control inside the scrolling area. */}
          <div className="relative space-y-8 p-6">
            <Section title="Where you are" hint={currentStage(recipe)?.hint ?? "You set your own limits below. Pick a stage to replace them."}>
              <ToggleGroup
                type="single"
                variant="outline"
                spacing={0}
                aria-label="Where you are"
                value={currentStage(recipe)?.id ?? ""}
                onValueChange={(id) => {
                  const stage = STAGES.find((other) => other.id === id);
                  if (stage) onChange({ strictness: stage.strictness, highlightAt: stage.highlightAt, minItemLevel: stage.minItemLevel });
                }}
              >
                {STAGES.map(({ id, label }) => <ToggleGroupItem key={id} value={id} className={CHOICE}>{label}</ToggleGroupItem>)}
              </ToggleGroup>
            </Section>

            <Section title="Builds" hint="Gear for these builds stands out in teal. They also decide what the Items screen keeps.">
              <div className="flex flex-wrap gap-2">
                {[...recipe.ownBuilds.map(fromOwn), ...BUILDS].map((build) => {
                  const on = recipe.builds.includes(build.id);
                  return (
                    <Button key={build.id} size="sm" variant="outline" className="aria-pressed:border-primary aria-pressed:bg-selected aria-pressed:text-selected-foreground dark:aria-pressed:border-primary dark:aria-pressed:bg-selected" aria-pressed={on} onClick={() => toggleBuild(build.id)}>
                      {on && <Check />}
                      {build.ascendancy ? <>{build.ascendancy} <span className="font-normal opacity-85">{build.name}</span></> : build.name}
                    </Button>
                  );
                })}
              </div>
            </Section>

            <Section
              title="What to see"
              hint={hasPrices ? `“Valuable” hides what sells for less than ${recipe.highlightAt} exalted.` : "“Valuable” needs prices, and they aren’t loaded. Until then it shows everything."}
            >
              <ul className="divide-y">
                {RESOURCES.map((resource) => (
                  <li key={resource.id} className="flex items-center justify-between gap-4 py-1.5">
                    <div>
                      <p>{resource.label}</p>
                      <p className="text-sm text-muted-foreground">{resource.example}</p>
                    </div>
                    <ToggleGroup
                      type="single"
                      size="sm"
                      variant="outline"
                      spacing={0}
                      aria-label={resource.label}
                      value={recipe.resources[resource.id] ?? "show"}
                      // Radix sends an empty value when the active choice is pressed again.
                      onValueChange={(value) => value && onChange({ resources: { ...recipe.resources, [resource.id]: value as Visibility } })}
                    >
                      <ToggleGroupItem value="show" className={CHOICE}>Show</ToggleGroupItem>
                      {resource.priced && <ToggleGroupItem value="valuable" className={CHOICE}>Valuable</ToggleGroupItem>}
                      <ToggleGroupItem value="hide" className={CHOICE}>Hide</ToggleGroupItem>
                    </ToggleGroup>
                  </li>
                ))}
              </ul>
            </Section>

            <Section title="Your own rules" hint="These win over everything else.">
              <RuleList rules={recipe.rules} onChange={(rules) => onChange({ rules })} />
            </Section>

            <Section title="Limits">
              <div className="flex flex-wrap gap-x-8 gap-y-5">
                <NumberField id="highlight-at" label="Valuable from" unit="exalted" min={0.01} value={recipe.highlightAt} onChange={(highlightAt) => onChange({ highlightAt })} />
                <NumberField id="min-item-level" label="Build gear from item level" min={1} max={100} whole value={recipe.minItemLevel} onChange={(minItemLevel) => onChange({ minItemLevel })} />
                <div className="space-y-1.5">
                  <Label htmlFor="strictness">Everything else</Label>
                  <Select value={recipe.strictness} onValueChange={(value) => onChange({ strictness: value as Strictness })}>
                    <SelectTrigger id="strictness" className="w-44"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {STRICTNESS.map(({ id, label }) => <SelectItem key={id} value={id}>{label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <p className="text-sm text-muted-foreground">{strictness.hint}</p>
                </div>
              </div>
            </Section>
          </div>
        </ScrollArea>
        <FilterPreview recipe={recipe} builds={builds} rules={gameFilter.rules} />
      </div>
      <SaveBar recipe={recipe} gameFilter={gameFilter} onChange={onChange} />
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-3">
      <div>
        <h2 id={id} className="text-lg font-semibold">{title}</h2>
        {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

const ACTIONS: Record<RuleAction, string> = { highlight: "Highlight", show: "Show", hide: "Hide" };

function RuleList({ rules, onChange }: { rules: Rule[]; onChange: (rules: Rule[]) => void }) {
  const [name, setName] = useState("");
  const [action, setAction] = useState<RuleAction>("highlight");
  const listId = useId();
  const names = useMemo(filterNames, []);

  const add = (event: FormEvent) => {
    event.preventDefault();
    const wanted = name.trim().toLowerCase();
    const item = names.find((known) => known.toLowerCase() === wanted);
    if (!item) {
      toast.error("Pick an item from the list. The game rejects names it doesn’t know.");
      return;
    }
    onChange([itemRule(nextRuleId(rules), item, action), ...rules]);
    setName("");
  };

  return (
    <div className="space-y-3">
      <form onSubmit={add} className="flex gap-2">
        <Select value={action} onValueChange={(value) => setAction(value as RuleAction)}>
          <SelectTrigger aria-label="What to do" className="w-32"><SelectValue /></SelectTrigger>
          <SelectContent>
            {Object.entries(ACTIONS).map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Input aria-label="Item name" placeholder="Item name" list={listId} value={name} onChange={(event) => setName(event.target.value)} />
        <datalist id={listId}>{names.map((known) => <option key={known} value={known} />)}</datalist>
        <Button type="submit" variant="outline" disabled={!name.trim()}><Plus /> Add</Button>
      </form>
      {rules.length > 0 && (
        <ul className="divide-y">
          {rules.map((rule) => (
            <li key={rule.id} className="flex items-center justify-between gap-3 py-1.5">
              <div className="min-w-0">
                <p className="truncate"><span className="font-medium">{ACTIONS[rule.action]}</span> {describeRule(rule)}</p>
                {rule.note && <p className="truncate text-sm text-muted-foreground">{rule.note}</p>}
              </div>
              <Button variant="ghost" size="icon" aria-label={`Remove rule: ${ACTIONS[rule.action]} ${describeRule(rule)}`} onClick={() => onChange(rules.filter((other) => other.id !== rule.id))}>
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SaveBar({ recipe, gameFilter, onChange }: { recipe: Recipe; gameFilter: GameFilter; onChange: (change: Partial<Recipe>) => void }) {
  const { save, saving, needsReload, dismissReload, path } = gameFilter;
  return (
    <footer className="border-t bg-card">
      {needsReload && (
        <div role="status" className="flex items-center gap-3 border-b px-6 py-2 text-sm" title={path ?? undefined}>
          <RefreshCw className="size-4 shrink-0 text-trade" aria-hidden />
          <p className="flex-1">
            Saved as “{recipe.name}”. In the game, open Options, pick it in the item filter list, or press reload if it’s already on.
          </p>
          <Button size="sm" variant="ghost" onClick={dismissReload}>Done</Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-6 py-3">
        <Button onClick={save} disabled={saving || !isDesktop || !recipe.name.trim()}>
          {saving ? "Saving…" : "Save filter"}
        </Button>
        <div className="flex items-center gap-2">
          <Switch id="auto-save" checked={recipe.autoSave} disabled={!isDesktop} onCheckedChange={(autoSave) => onChange({ autoSave })} />
          <Label htmlFor="auto-save">Save every change</Label>
        </div>
        <div className="flex items-center gap-2">
          <Label htmlFor="filter-name">Name</Label>
          <Input id="filter-name" className="w-40" value={recipe.name} maxLength={60} onChange={(event) => onChange({ name: event.target.value })} />
        </div>
        <div className="ml-auto"><ConnectDialog /></div>
      </div>
    </footer>
  );
}
