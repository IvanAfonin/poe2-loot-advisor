import { Check, Pencil, Plus, RefreshCw, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { type FormEvent, Fragment, type ReactNode, useId, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Toggle } from "@/components/ui/toggle";
import { PriceChange } from "@/features/PriceChange";
import { RARITY_TEXT, VERDICTS } from "@/features/verdicts";
import type { GameFilter } from "@/hooks/useGameFilter";
import { ago, useNow } from "@/hooks/useNow";
import type { Build } from "@/lib/builds";
import { askingPrice, type Entry, formatValue, sellNow, sessionTotals } from "@/lib/entries";
import { formatExalted, type Price, type PriceBook } from "@/lib/prices";
import { type BlockId, BLOCKS, type Settings } from "@/lib/settings";
import { cn } from "@/lib/utils";

interface Props {
  entries: Entry[];
  book: PriceBook | null;
  gameFilter: GameFilter;
  filterName: string;
  builds: Build[];
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  /** Unix milliseconds. */
  sessionStart: number;
  onRestartSession: () => void;
  /** Opens another screen. */
  onOpen: (screen: string) => void;
}

/**
 * Everything worth a quick look while playing, for a second monitor. Sizes are in em and grow
 * with the window, so that it stays readable from a distance.
 */
export function LivePage({ entries, book, gameFilter, filterName, builds, settings, onSettings, sessionStart, onRestartSession, onOpen }: Props) {
  const now = useNow();
  const [choosing, setChoosing] = useState(false);
  const rate = book?.source.exaltedPerDivine;
  const [last, ...before] = entries.filter(({ saved }) => !saved.hidden && !saved.soldAt);

  const blocks: Record<BlockId, ReactNode> = {
    sell: <SellNow entries={entries} rate={rate} onOpen={() => onOpen("sell")} />,
    prices: <Watched book={book} names={settings.watched} onChange={(watched) => onSettings({ watched })} />,
    pickup: <WorthPickingUp book={book} />,
    session: <Session entries={entries} rate={rate} start={sessionStart} onRestart={onRestartSession} />,
    shopping: <ShoppingList entries={entries} builds={builds} book={book} />,
    movers: <Movers book={book} />,
  };

  return (
    <div className="h-full overflow-y-auto" style={{ fontSize: "clamp(14px, 1.3vw, 30px)" }}>
      <div className="flex min-h-full flex-col gap-[0.8em] p-[0.8em]">
        {gameFilter.needsReload && (
          <div role="status" className="flex items-center gap-[0.75em] rounded-lg border border-trade bg-card px-[1em] py-[0.6em]">
            <RefreshCw className="size-[1.4em] shrink-0 text-trade" aria-hidden />
            <p className="flex-1 text-[1.1em] font-semibold">Reload “{filterName}” in the game’s options</p>
            <Button variant="secondary" onClick={gameFilter.dismissReload}>Done</Button>
          </div>
        )}
        <div className="grid flex-1 grid-cols-3 gap-[0.8em]">
          <div className="flex min-w-0 flex-col gap-[0.8em]">
            <LastItem entry={last} rate={rate} now={now} />
            {before.length > 0 && <Before entries={before.slice(0, 4)} rate={rate} onOpen={() => onOpen("items")} />}
          </div>
          {[0, 1].map((column) => (
            <div key={column} className="flex min-w-0 flex-col gap-[0.8em]">
              {BLOCKS.filter((block) => block.column === column && settings.blocks.includes(block.id)).map(({ id }) => <Fragment key={id}>{blocks[id]}</Fragment>)}
            </div>
          ))}
        </div>
        <footer className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}><SlidersHorizontal /> Choose blocks</Button>
          {!choosing && book && <p className="ml-auto text-sm text-muted-foreground">Prices updated {ago(book.source.fetchedAt * 1000, now)}. They reload when they are an hour old.</p>}
          {choosing &&
            BLOCKS.map(({ id, label }) => {
              const on = settings.blocks.includes(id);
              return (
                <Toggle
                  key={id}
                  size="sm"
                  variant="outline"
                  className="data-[state=on]:border-primary data-[state=on]:bg-selected data-[state=on]:text-selected-foreground"
                  pressed={on}
                  onPressedChange={() => onSettings({ blocks: on ? settings.blocks.filter((other) => other !== id) : [...settings.blocks, id] })}
                >
                  {label}
                </Toggle>
              );
            })}
        </footer>
      </div>
    </div>
  );
}

function Before({ entries, rate, onOpen }: { entries: Entry[]; rate?: number; onOpen: () => void }) {
  return (
    <Panel title="Before that" onMore={onOpen}>
      <ul className="divide-y">
        {entries.map((entry) => {
          const verdict = VERDICTS[entry.result.verdict];
          return (
            <li key={entry.id} className="flex items-baseline gap-[1em] py-[0.3em]">
              <span className={cn("min-w-0 flex-1 truncate font-medium", RARITY_TEXT[entry.item.rarity])}>{entry.item.name}</span>
              <span className="whitespace-nowrap tabular-nums">{formatValue(entry.result.value, rate)}</span>
              <span className={cn("font-semibold whitespace-nowrap", verdict.text)}>{verdict.label}</span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function SellNow({ entries, rate, onOpen }: { entries: Entry[]; rate?: number; onOpen: () => void }) {
  const selling = entries.filter((entry) => entry.selling);
  const pick = sellNow(selling, rate);
  const best = selling.reduce<Entry | null>((top, entry) => ((askingPrice(entry) ?? 0) > (top ? (askingPrice(top) ?? 0) : 0) ? entry : top), null);
  const show = pick?.entry ?? best;
  return (
    <Panel title="Sell now" onMore={onOpen}>
      {show ? (
        <>
          <div className="flex items-baseline justify-between gap-[0.75em]">
            <p className={cn("truncate text-[1.25em] font-semibold", RARITY_TEXT[show.item.rarity])}>{show.item.name}</p>
            <p className="text-[1.25em] font-semibold whitespace-nowrap tabular-nums">{askingPrice(show) === null ? "No price" : formatExalted(askingPrice(show)!, rate)}</p>
          </div>
          <p className={pick ? (pick.change > 0 ? "text-keep" : "text-destructive") : "text-muted-foreground"}>
            {pick
              ? `${pick.change > 0 ? "Up" : "Down"} ${Math.round(Math.abs(pick.change) * 100)}% since you copied it${pick.change > 0 ? "" : ", so sell it soon"}`
              : "Your most valuable item. No price has moved yet."}
          </p>
          <p className="mt-[0.4em] border-t pt-[0.4em]">
            {selling.length} to sell, <span className="font-semibold tabular-nums">{formatExalted(selling.reduce((sum, entry) => sum + (askingPrice(entry) ?? 0), 0), rate)}</span> in total
          </p>
        </>
      ) : (
        <p className="text-muted-foreground">Nothing on your sell list yet.</p>
      )}
    </Panel>
  );
}

function WorthPickingUp({ book }: { book: PriceBook | null }) {
  if (!book) return null;
  return (
    <Panel title="Worth picking up">
      <ul>
        {book.mostValuable(false, 5).map((price) => <PickUp key={price.name} name={price.name} price={price} book={book} className="text-rarity-currency" />)}
      </ul>
      <ul className="mt-[0.4em] border-t pt-[0.4em]">
        {book.mostValuable(true, 5).map((price) => (
          // Uniques drop unidentified, so the base is what the player sees on the ground.
          <PickUp key={price.name} name={price.name} base={price.baseType} price={price} book={book} className="text-rarity-unique" />
        ))}
      </ul>
    </Panel>
  );
}

function PickUp({ name, base, price, book, className }: { name: string; base?: string | null; price: Price; book: PriceBook; className: string }) {
  return (
    <li className="flex items-baseline gap-[0.75em] py-[0.15em]">
      <span className="min-w-0 flex-1 truncate" title={name}>
        <span className={className}>{base ?? name}</span> {base && <span className="text-[0.85em] text-muted-foreground">{name}</span>}
      </span>
      <span className="font-semibold whitespace-nowrap tabular-nums">{formatExalted(book.toExalted(price.divine), book.source.exaltedPerDivine)}</span>
    </li>
  );
}

function Session({ entries, rate, start, onRestart }: { entries: Entry[]; rate?: number; start: number; onRestart: () => void }) {
  const { found, items, sold } = sessionTotals(entries, start);
  return (
    <Panel
      title="This session"
      note={`since ${new Date(start).toLocaleTimeString([], { timeStyle: "short" })}`}
      action={<Button variant="ghost" size="icon-sm" aria-label="Start a new session" title="Start a new session" onClick={onRestart}><RotateCcw /></Button>}
    >
      <dl className="grid grid-cols-2 gap-[0.75em]">
        <div>
          <dt className="text-[0.85em] text-muted-foreground">Copied, {items} {items === 1 ? "item" : "items"}</dt>
          <dd className="text-[1.5em] leading-tight font-semibold tabular-nums">{formatExalted(found, rate)}</dd>
        </div>
        <div>
          <dt className="text-[0.85em] text-muted-foreground">Sold</dt>
          <dd className="text-[1.5em] leading-tight font-semibold text-keep tabular-nums">{formatExalted(sold, rate)}</dd>
        </div>
      </dl>
    </Panel>
  );
}

const MAX_SHOPPING = 8;

function ShoppingList({ entries, builds, book }: { entries: Entry[]; builds: Build[]; book: PriceBook | null }) {
  const earned = entries.reduce((sum, { saved }) => sum + (saved.soldFor ?? 0), 0);
  const wanted = [...new Set(builds.flatMap((build) => build.uniques))]
    .flatMap((name) => {
      const quote = book?.unique(name);
      return quote ? [{ name, price: quote.low }] : [];
    })
    .sort((a, b) => a.price - b.price);
  return (
    <Panel title="Build shopping list" note={earned > 0 ? `you sold for ${formatExalted(earned, book?.source.exaltedPerDivine)}` : undefined}>
      {wanted.length === 0 ? (
        <p className="text-muted-foreground">No uniques with a price in the builds you turned on.</p>
      ) : (
        <ul>
          {wanted.slice(0, MAX_SHOPPING).map(({ name, price }) => (
            <li key={name} className="flex items-center gap-[0.5em] py-[0.15em]">
              <span className="min-w-0 flex-1 truncate text-rarity-unique">{name}</span>
              {price <= earned && <Check className="size-[1em] text-keep" aria-label="Your sales cover it" />}
              <span className="font-semibold tabular-nums">{formatExalted(price, book!.source.exaltedPerDivine)}</span>
            </li>
          ))}
          {wanted.length > MAX_SHOPPING && <li className="text-[0.85em] text-muted-foreground">and {wanted.length - MAX_SHOPPING} that cost more</li>}
        </ul>
      )}
    </Panel>
  );
}

/** A week of prices as a line. The number next to it says the same, so screen readers skip it. */
function TrendLine({ values }: { values: number[] }) {
  if (values.length < 2) return <span />;
  const low = Math.min(...values);
  const span = Math.max(...values) - low || 1;
  const points = values.map((value, index) => `${((index / (values.length - 1)) * 58 + 1).toFixed(1)},${(17 - ((value - low) / span) * 14).toFixed(1)}`);
  return (
    <svg viewBox="0 0 60 20" className="h-[1.1em] w-[3.3em] text-muted-foreground" aria-hidden>
      <polyline points={points.join(" ")} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function Panel({ title, note, action, onMore, children }: { title: string; note?: string; action?: ReactNode; onMore?: () => void; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="rounded-lg bg-card p-[1em]">
      <header className="mb-[0.4em] flex items-center justify-between gap-[1em]">
        <h2 id={id} className="font-semibold">
          {title} {note && <span className="text-[0.85em] font-normal text-muted-foreground">{note}</span>}
        </h2>
        {action}
        {onMore && <Button variant="link" size="sm" className="h-auto p-0" onClick={onMore}>Open</Button>}
      </header>
      {children}
    </section>
  );
}

function LastItem({ entry, rate, now }: { entry?: Entry; rate?: number; now: number }) {
  if (!entry) {
    return (
      <section className="flex flex-1 flex-col items-center justify-center rounded-lg bg-card p-[2em] text-center">
        <h2 className="text-[1.3em] font-semibold">No item yet</h2>
        <p className="text-muted-foreground">Hover over an item in the game and press Ctrl+C. The advice shows up here.</p>
      </section>
    );
  }
  const { item, result, saved } = entry;
  const verdict = VERDICTS[result.verdict];
  const value = formatValue(result.value, rate);
  return (
    <section aria-label="Last item" aria-live="polite" className="space-y-[0.6em] rounded-lg bg-card p-[1.25em]">
      <div className="flex items-start justify-between gap-[1em]">
        <p className={cn("flex items-center gap-[0.35em] text-[2.2em] leading-tight font-bold", verdict.text)}>
          <verdict.icon className="size-[0.9em]" aria-hidden /> {verdict.label}
        </p>
        {value && <p className="text-[1.9em] leading-tight font-bold tabular-nums">{value}</p>}
      </div>
      <div>
        <h2 className={cn("text-[1.5em] leading-snug font-semibold text-balance", RARITY_TEXT[item.rarity])}>
          {item.name}
          {item.stackSize > 1 && <span className="text-muted-foreground"> ×{item.stackSize}</span>}
        </h2>
        <p className="text-muted-foreground">
          {[item.baseType && item.baseType !== item.name ? item.baseType : item.itemClass, saved.copiedAt && ago(saved.copiedAt, now)].filter(Boolean).join(" · ")}
        </p>
      </div>
      <p className="text-[1.15em]">{result.reason}</p>
      <PriceChange entry={entry} rate={rate} />
      {result.stats.length > 0 && (
        <ul className="space-y-[0.15em]">
          {/* One line can count as two stats, such as levels of all attack skills. */}
          {[...new Map(result.stats.map((roll) => [roll.text, roll])).values()].sort((a, b) => b.quality - a.quality).slice(0, 5).map((roll) => (
            <li key={roll.text} className="flex justify-between gap-[1em]">
              <span className="truncate">{roll.text}</span>
              {roll.tier && <span className="shrink-0 text-muted-foreground">Tier {roll.tier}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Change({ percent }: { percent?: number | null }) {
  if (percent === null || percent === undefined || Math.abs(percent) < 1) return <span className="text-muted-foreground">0%</span>;
  const up = percent > 0;
  return (
    <span className={cn("font-medium tabular-nums", up ? "text-keep" : "text-destructive")}>
      {up ? "+" : "−"}{Math.round(Math.abs(percent))}%
    </span>
  );
}

function PriceRow({ name, price, book, onRemove }: { name: string; price: Price | null; book: PriceBook; onRemove?: () => void }) {
  // A Divine Orb in Divine Orbs would always say 1.
  const rate = name === "Divine Orb" ? undefined : book.source.exaltedPerDivine;
  return (
    <li className="grid grid-cols-[1fr_auto_auto_3.2em_auto] items-center gap-x-[0.6em] py-[0.25em]">
      <span className="truncate">{name}</span>
      <span className="font-semibold tabular-nums">{price ? formatExalted(book.toExalted(price.divine), rate) : "No price"}</span>
      {price ? <TrendLine values={book.trend(price)} /> : <span />}
      <span className="text-right">{price && <Change percent={book.change(price)} />}</span>
      {onRemove && <Button variant="ghost" size="icon-xs" aria-label={`Remove ${name}`} onClick={onRemove}><X /></Button>}
    </li>
  );
}

function Watched({ book, names, onChange }: { book: PriceBook | null; names: string[]; onChange: (names: string[]) => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const listId = useId();
  const known = useMemo(() => (editing ? (book?.names() ?? []) : []), [book, editing]);

  const add = (event: FormEvent) => {
    event.preventDefault();
    const name = known.find((other) => other.toLowerCase() === text.trim().toLowerCase());
    if (!name) {
      toast.error("Pick an item from the list.");
      return;
    }
    onChange([...new Set([...names, name])]);
    setText("");
  };
  return (
    <Panel
      title="Exchange rates"
      note={book ? "7 days" : undefined}
      action={
        book && (
          <Button variant="ghost" size="icon-sm" aria-label="Choose prices" aria-pressed={editing} onClick={() => setEditing(!editing)}>
            {editing ? <X /> : <Pencil />}
          </Button>
        )
      }
    >
      {book ? (
        <ul className="divide-y">
          {names.map((name) => (
            <PriceRow key={name} name={name} price={book.listing(name)} book={book} onRemove={editing ? () => onChange(names.filter((other) => other !== name)) : undefined} />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">No prices loaded.</p>
      )}
      {editing && (
        <form onSubmit={add} className="mt-[0.5em] flex gap-2">
          <Input aria-label="Item to add" placeholder="Item name" list={listId} value={text} onChange={(event) => setText(event.target.value)} />
          <datalist id={listId}>{known.map((name) => <option key={name} value={name} />)}</datalist>
          <Button type="submit" variant="outline" disabled={!text.trim()}><Plus /> Add</Button>
        </form>
      )}
    </Panel>
  );
}

function Movers({ book }: { book: PriceBook | null }) {
  const movers = book?.movers(4) ?? [];
  if (!book || movers.length === 0) return null;
  return (
    <Panel title="Moved most" note="7 days">
      <ul className="divide-y">
        {movers.map((price) => <PriceRow key={price.name} name={price.name} price={price} book={book} />)}
      </ul>
    </Panel>
  );
}
