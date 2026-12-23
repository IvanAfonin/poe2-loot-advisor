import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Toaster } from "@/components/ui/sonner";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BuildsPage } from "@/features/BuildsPage";
import { FilterPage } from "@/features/FilterPage";
import { type Entry, ItemsPage } from "@/features/ItemsPage";
import { SettingsPage } from "@/features/SettingsPage";
import { usePrices } from "@/hooks/usePrices";
import { useStored } from "@/hooks/useStored";
import { canWatch, isDesktop, onItemCopied, setWatching } from "@/lib/backend";
import { BUILDS } from "@/lib/builds";
import { evaluate } from "@/lib/evaluate";
import { parseItem, splitItems } from "@/lib/item/parse";
import { DEFAULT_SETTINGS, type Settings } from "@/lib/settings";

const MAX_ITEMS = 300;

interface SavedItem {
  id: string;
  raw: string;
}

export default function App() {
  const [settings, setSettings] = useStored<Settings>("settings", DEFAULT_SETTINGS);
  const [saved, setSaved] = useStored<SavedItem[]>("items", []);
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

  const builds = useMemo(() => BUILDS.filter((build) => settings.buildIds.includes(build.id)), [settings.buildIds]);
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
    <Tabs defaultValue="items" className="flex h-dvh flex-col gap-0">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b px-4 py-2">
        <h1 className="sr-only">PoE2 Loot Advisor</h1>
        <TabsList>
          <TabsTrigger value="items">Items</TabsTrigger>
          <TabsTrigger value="builds">Builds</TabsTrigger>
          <TabsTrigger value="filter">Loot filter</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>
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
          <BuildsPage selected={settings.buildIds} onChange={(buildIds) => change({ buildIds })} />
        </TabsContent>
        <TabsContent value="filter" className="h-full">
          <FilterPage settings={settings} builds={builds} prices={book} onChange={change} />
        </TabsContent>
        <TabsContent value="settings" className="h-full">
          <SettingsPage settings={settings} onChange={change} />
        </TabsContent>
      </main>
      <Toaster />
    </Tabs>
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
