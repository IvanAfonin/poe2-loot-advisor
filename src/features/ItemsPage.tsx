import { Check, ClipboardPaste, ExternalLink, Plus, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import { PriceChange } from "@/features/PriceChange";
import { RARITY_TEXT, VERDICT_ORDER, VERDICTS } from "@/features/verdicts";
import { canWatch, openLink } from "@/lib/backend";
import type { Verdict } from "@/lib/evaluate";
import { type Entry, formatValue, type SavedItem } from "@/lib/entries";
import { tradeSearch } from "@/lib/trade";
import { cn } from "@/lib/utils";

interface Props {
  entries: Entry[];
  league: string;
  watching: boolean;
  exaltedPerDivine?: number;
  onAdd: (text: string) => number;
  onRemove: (id: string) => void;
  onClear: () => void;
  onChange: (id: string, change: Partial<SavedItem>) => void;
}

export function ItemsPage({ entries, league, watching, exaltedPerDivine, onAdd, onRemove, onClear, onChange }: Props) {
  const [filter, setFilter] = useState<Verdict | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // A newly copied item takes over the detail view, even if another one was open.
  const newestId = entries[0]?.id ?? null;
  const [seenId, setSeenId] = useState(newestId);
  if (newestId !== seenId) {
    setSeenId(newestId);
    setSelectedId(null);
    setFilter(null);
  }

  const counts = useMemo(() => {
    const result = new Map<Verdict, number>();
    for (const { result: { verdict } } of entries) result.set(verdict, (result.get(verdict) ?? 0) + 1);
    return result;
  }, [entries]);
  const active = filter && counts.has(filter) ? filter : null;
  const visible = active ? entries.filter((entry) => entry.result.verdict === active) : entries;
  const selected = visible.find((entry) => entry.id === selectedId) ?? visible[0];

  if (entries.length === 0) {
    return (
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyTitle>Copy an item from the game</EmptyTitle>
          <EmptyDescription>
            {watching
              ? "Hover over an item in Path of Exile 2 and press Ctrl+C. It shows up here with advice."
              : canWatch
                ? "Turn on “Read copied items” above, then hover over an item in the game and press Ctrl+C."
                : "Press Ctrl+C on an item in Path of Exile 2, then paste it here."}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent><PasteDialog onAdd={onAdd} /></EmptyContent>
      </Empty>
    );
  }

  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(20rem,2fr)_3fr] divide-x">
      <section aria-label="Copied items" className="flex min-h-0 flex-col">
        <div className="flex flex-wrap gap-1 border-b p-2">
          <FilterButton pressed={active === null} onClick={() => setFilter(null)} label="All" count={entries.length} />
          {VERDICT_ORDER.filter((verdict) => counts.has(verdict)).map((verdict) => (
            <FilterButton
              key={verdict}
              pressed={active === verdict}
              onClick={() => setFilter(verdict)}
              label={VERDICTS[verdict].label}
              count={counts.get(verdict)!}
              className={VERDICTS[verdict].text}
            />
          ))}
        </div>
        <ScrollArea className="min-h-0 flex-1">
          <ul className="divide-y">
            {visible.map((entry) => (
              <ItemRow
                key={entry.id}
                entry={entry}
                selected={entry.id === selected?.id}
                rate={exaltedPerDivine}
                onSelect={() => setSelectedId(entry.id)}
              />
            ))}
          </ul>
        </ScrollArea>
        <div className="flex justify-between border-t p-2">
          <PasteDialog onAdd={onAdd} />
          <Button variant="ghost" size="sm" onClick={onClear}>Clear list</Button>
        </div>
      </section>
      {selected && (
        <ItemDetail key={selected.id} entry={selected} league={league} rate={exaltedPerDivine} onRemove={() => onRemove(selected.id)} onChange={(change) => onChange(selected.id, change)} />
      )}
    </div>
  );
}

function FilterButton({ pressed, onClick, label, count, className }: { pressed: boolean; onClick: () => void; label: string; count: number; className?: string }) {
  return (
    <Button variant={pressed ? "secondary" : "ghost"} size="sm" aria-pressed={pressed} onClick={onClick} className={className}>
      {label} <span className="tabular-nums opacity-70">{count}</span>
    </Button>
  );
}

function ItemRow({ entry, selected, rate, onSelect }: { entry: Entry; selected: boolean; rate?: number; onSelect: () => void }) {
  const { item, result } = entry;
  const verdict = VERDICTS[result.verdict];
  return (
    <li>
      <button
        type="button"
        aria-current={selected}
        onClick={onSelect}
        className={cn("grid w-full grid-cols-[1fr_auto] gap-x-3 px-3 py-2 text-left outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset", selected && "bg-accent inset-shadow-[3px_0_0_var(--primary)]")}
      >
        <span className={cn("truncate font-medium", RARITY_TEXT[item.rarity])}>
          {item.name}
          {item.stackSize > 1 && <span className="text-muted-foreground"> ×{item.stackSize}</span>}
        </span>
        <span className={cn("flex items-center gap-1.5 text-sm font-medium", verdict.text)}>
          <verdict.icon className="size-3.5" aria-hidden /> {verdict.label}
        </span>
        <span className="truncate text-sm text-muted-foreground">
          {item.baseType && item.baseType !== item.name ? item.baseType : item.itemClass}
        </span>
        <span className="text-right text-sm text-muted-foreground tabular-nums">{formatValue(result.value, rate)}</span>
      </button>
    </li>
  );
}

function ItemDetail({ entry, league, rate, onRemove, onChange }: { entry: Entry; league: string; rate?: number; onRemove: () => void; onChange: (change: Partial<SavedItem>) => void }) {
  const { item, result } = entry;
  const verdict = VERDICTS[result.verdict];
  const facts = [
    item.itemClass,
    item.itemLevel && `Item level ${item.itemLevel}`,
    item.dps && `${Math.round(item.dps.total)} DPS`,
    item.sockets > 0 && `${item.sockets} ${item.sockets === 1 ? "socket" : "sockets"}`,
    item.corrupted && "Corrupted",
    item.mirrored && "Mirrored",
  ].filter(Boolean);
  const value = formatValue(result.value, rate);
  const search = tradeSearch(item, league, result.stats);
  const rolls = new Map(result.stats.map((roll) => [roll.text, roll]));

  return (
    <ScrollArea className="min-h-0">
      <article className="space-y-6 p-6">
        <header className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className={cn("text-xl font-semibold text-balance", RARITY_TEXT[item.rarity])}>{item.name}</h2>
            {item.baseType && item.baseType !== item.name && <p className={RARITY_TEXT[item.rarity]}>{item.baseType}</p>}
            <p className="mt-1 text-sm text-muted-foreground">{facts.join(" · ")}</p>
          </div>
          <Button variant="ghost" size="icon" aria-label="Remove from list" onClick={onRemove}><X /></Button>
        </header>

        <div className="space-y-3 rounded-lg bg-card p-4">
          <p className={cn("flex items-center gap-2 text-lg font-semibold", verdict.text)}>
            <verdict.icon className="size-5" aria-hidden /> {verdict.label}
          </p>
          <p>{result.reason}</p>
          <dl className="flex flex-wrap gap-x-8 gap-y-2">
            {value && (
              <div>
                <dt className="text-sm text-muted-foreground">{item.stackSize > 1 ? `Value of ${item.stackSize}` : "Value"}</dt>
                <dd className="font-medium tabular-nums">{value} <PriceChange entry={entry} rate={rate} /></dd>
              </div>
            )}
            {result.score !== null && (
              <div>
                <dt className="text-sm text-muted-foreground">Modifier score</dt>
                <dd className="font-medium tabular-nums">{result.score} of 100</dd>
              </div>
            )}
          </dl>
          {result.score !== null && (
            <p className="text-sm text-muted-foreground">
              The score is this app’s estimate, not a price. Rare items have no public price list.
            </p>
          )}
          <div className="space-y-1.5">
            <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => openLink(search.url)}>
              {search.looksFor.length > 0 ? "Find similar on the trade site" : "Find it on the trade site"} <ExternalLink />
            </Button>
            <Button size="sm" variant="outline" aria-pressed={entry.selling} onClick={() => onChange({ selling: !entry.selling })}>
              {entry.selling ? <><Check /> On the sell list</> : <><Plus /> Add to sell list</>}
            </Button>
            </div>
            {search.looksFor.length > 0 && (
              <p className="text-sm text-muted-foreground">Looks for {item.itemClass.toLowerCase()} with {search.looksFor.join(", ")}, or a little less.</p>
            )}
          </div>
        </div>

        {result.builds.length > 0 && (
          <section className="space-y-2">
            <h3 className="font-semibold">Builds that want it</h3>
            <ul className="space-y-2">
              {result.builds.map(({ build, score, reason }) => (
                <li key={build.id} className="flex items-start justify-between gap-4">
                  <div>
                    <p>{build.ascendancy} <span className="text-muted-foreground">{build.name}</span></p>
                    <p className="text-sm text-muted-foreground">{reason}</p>
                  </div>
                  <Badge variant="outline" className="tabular-nums">{score}% fit</Badge>
                </li>
              ))}
            </ul>
          </section>
        )}

        {item.mods.length > 0 && (
          <section className="space-y-2">
            <h3 className="font-semibold">Modifiers</h3>
            <ul className="space-y-1.5 text-sm">
              {item.mods.map((mod, index) => {
                const roll = rolls.get(mod.text);
                return (
                  // Items can repeat a line, so the position is part of the key.
                  <li key={`${index}-${mod.text}`} className="flex items-baseline justify-between gap-4">
                    <span className={roll ? "" : "text-muted-foreground"}>{mod.text}</span>
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                      {mod.tier ? `Tier ${mod.tier}` : mod.source === "rune" || mod.source === "implicit" ? mod.source : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </article>
    </ScrollArea>
  );
}

function PasteDialog({ onAdd }: { onAdd: (text: string) => number }) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const submit = () => {
    const added = onAdd(text);
    if (added === 0) {
      toast.error("No item found. The text should start with “Item Class:”.");
      return;
    }
    setText("");
    setOpen(false);
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant="outline" size="sm"><ClipboardPaste /> Paste items</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Paste items</DialogTitle>
          <DialogDescription>Paste text copied from the game. You can paste several items at once.</DialogDescription>
        </DialogHeader>
        <Textarea
          aria-label="Item text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="h-64 font-mono text-sm"
          placeholder={"Item Class: Rings\nRarity: Rare\n…"}
        />
        <DialogFooter>
          <DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose>
          <Button onClick={submit} disabled={!text.trim()}>Add items</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
