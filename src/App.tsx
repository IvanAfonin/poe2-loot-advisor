import { Filter, Hammer, type LucideIcon, Package, RefreshCw, Settings as SettingsIcon } from "lucide-react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { useCallback, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Toaster } from "@/components/ui/sonner";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { BuildsPage } from "@/features/BuildsPage";
import { FilterPage } from "@/features/FilterPage";
import { type Entry, ItemsPage } from "@/features/ItemsPage";
import { SettingsPage } from "@/features/SettingsPage";
import { useGameFilter } from "@/hooks/useGameFilter";
import { usePrices } from "@/hooks/usePrices";
import { useRecipe } from "@/hooks/useRecipe";
import { useStored } from "@/hooks/useStored";
import { canWatch, isDesktop, onItemCopied, setWatching } from "@/lib/backend";
import { BUILDS, fromOwn } from "@/lib/builds";
import { evaluate } from "@/lib/evaluate";
import { parseItem, splitItems } from "@/lib/item/parse";
import { DEFAULT_SETTINGS, type Settings } from "@/lib/settings";

const MAX_ITEMS = 300;

const SCREENS: { id: string; label: string; icon: LucideIcon }[] = [
  { id: "items", label: "Items", icon: Package },
  { id: "builds", label: "Builds", icon: Hammer },
  { id: "filter", label: "Loot filter", icon: Filter },
  { id: "settings", label: "Settings", icon: SettingsIcon },
];

interface SavedItem {
  id: string;
  raw: string;
}

export default function App() {
  const [settings, setSettings] = useStored<Settings>("settings", DEFAULT_SETTINGS);
  const [saved, setSaved] = useStored<SavedItem[]>("items", []);
  const { recipe, loaded, change: changeRecipe } = useRecipe();
  const { book, leagues, loading, error, refresh } = usePrices(settings.league);

  const change = useCallback((next: Partial<Settings>) => setSettings((old) => ({ ...old, ...next })), [setSettings]);

  const add = useCallback(
    (text: string) => {
      const texts = splitItems(text).filter((raw) => parseItem(raw) !== null);
      // Copying the same item again moves it to the top instead of adding it twice.
      const fresh = [...new Set(texts)].reverse();
      if (fresh.length > 0) {
        setSaved((old) =>
          [...fresh.map((raw) => ({ id: crypto.randomUUID(), raw })), ...old.filter(({ raw }) => !fresh.includes(raw))].slice(0, MAX_ITEMS),
        );
      }
      return texts.length;
    },
    [setSaved],
  );

  useEffect(() => onItemCopied(add), [add]);
  useEffect(() => setWatching(settings.watching), [settings.watching]);

  const builds = useMemo(() => [...recipe.ownBuilds.map(fromOwn), ...BUILDS].filter((build) => recipe.builds.includes(build.id)), [recipe.builds, recipe.ownBuilds]);
  const gameFilter = useGameFilter({ recipe, builds, prices: book, ready: loaded && !loading });
  const rate = book?.source.exaltedPerDivine;
  const entries = useMemo<Entry[]>(() => {
    // Without prices the divine rate is unknown, but then nothing has a price to compare either.
    const rules = { tradeAt: settings.tradeAt, sellAnywayAt: settings.sellAnywayAt * (rate ?? Infinity) };
    return saved.flatMap(({ id, raw }) => {
      const item = parseItem(raw);
      return item ? [{ id, item, result: evaluate(item, builds, book, rules) }] : [];
    });
  }, [saved, builds, book, rate, settings.tradeAt, settings.sellAnywayAt]);

  const leagueNames = [...new Set([settings.league, ...leagues.map((league) => league.id)])];

  return (
    <Tabs defaultValue="items" orientation="vertical" className="flex h-dvh gap-0 overflow-hidden">
      <h1 className="sr-only">PoE2 Loot Advisor</h1>
      <Navigation />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b px-4 py-2">
          <div className="flex items-center gap-2">
            <Switch id="watching" checked={canWatch && settings.watching} disabled={!canWatch} onCheckedChange={(watching) => change({ watching })} />
            <Label htmlFor="watching">Read copied items</Label>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <PriceStatus loading={loading} error={error} fetchedAt={book?.source.fetchedAt} missing={book?.source.missing.length ?? 0} />
            <Button variant="ghost" size="icon" aria-label="Refresh prices" disabled={loading || !isDesktop} onClick={refresh}>
              <RefreshCw className={loading ? "motion-safe:animate-spin" : ""} />
            </Button>
            <Select value={settings.league} onValueChange={(league) => change({ league })}>
              <SelectTrigger aria-label="League" className="w-56"><SelectValue /></SelectTrigger>
              <SelectContent>
                {leagueNames.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </header>
        <main className="min-h-0 flex-1">
          <TabsContent value="items" className="h-full">
            <ItemsPage
              entries={entries}
              league={settings.league}
              watching={canWatch && settings.watching}
              exaltedPerDivine={rate}
              onAdd={add}
              onRemove={(id) => setSaved((old) => old.filter((entry) => entry.id !== id))}
              onClear={() => setSaved([])}
            />
          </TabsContent>
          <TabsContent value="builds" className="h-full">
            <BuildsPage recipe={recipe} onChange={changeRecipe} />
          </TabsContent>
          <TabsContent value="filter" className="h-full">
            <FilterPage recipe={recipe} builds={builds} gameFilter={gameFilter} hasPrices={book !== null} onChange={changeRecipe} />
          </TabsContent>
          <TabsContent value="settings" className="h-full">
            <SettingsPage settings={settings} onChange={change} />
          </TabsContent>
        </main>
      </div>
      {/* Above the save bar, so a message never covers its buttons. */}
      <Toaster position="bottom-center" offset={76} />
    </Tabs>
  );
}

/** The bar on the left. Radix gives it arrow keys and marks the active screen. */
function Navigation() {
  return (
    <TabsPrimitive.List aria-label="Screens" className="flex w-22 shrink-0 flex-col gap-1 border-r bg-card p-2">
      {SCREENS.map(({ id, label, icon: Icon }) => (
        <TabsPrimitive.Trigger
          key={id}
          value={id}
          className="flex flex-col items-center gap-1 rounded-md px-1 py-2.5 text-xs text-muted-foreground outline-none hover:bg-accent/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=active]:bg-selected data-[state=active]:text-selected-foreground"
        >
          <Icon className="size-5" aria-hidden />
          {label}
        </TabsPrimitive.Trigger>
      ))}
    </TabsPrimitive.List>
  );
}

function PriceStatus({ loading, error, fetchedAt, missing }: { loading: boolean; error: string | null; fetchedAt?: number; missing: number }) {
  let text = "No prices";
  if (loading) text = "Loading prices…";
  else if (error) text = "Prices unavailable";
  else if (fetchedAt) {
    const time = new Date(fetchedAt * 1000).toLocaleString([], { dateStyle: "short", timeStyle: "short" });
    text = missing > 0 ? `Some prices missing, ${time}` : `Prices from ${time}`;
  }
  return (
    <p role="status" title={error ?? undefined} className={error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
      {text}
    </p>
  );
}
