import { Check, ExternalLink, Undo2, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { PriceChange } from "@/features/PriceChange";
import { RARITY_TEXT } from "@/features/verdicts";
import { openLink } from "@/lib/backend";
import { askingPrice, type Entry, type SavedItem } from "@/lib/entries";
import { formatExalted, parseExalted } from "@/lib/prices";
import { tradeSearch } from "@/lib/trade";
import { cn } from "@/lib/utils";

interface Props {
  entries: Entry[];
  league: string;
  /** Exalted Orbs per Divine Orb. */
  rate?: number;
  onChange: (id: string, change: Partial<SavedItem>) => void;
  onRemove: (id: string) => void;
}

const sum = (values: (number | null | undefined)[]) => values.reduce<number>((total, value) => total + (value ?? 0), 0);

export function SellPage({ entries, league, rate, onChange, onRemove }: Props) {
  const selling = entries.filter((entry) => entry.selling).sort((a, b) => (askingPrice(b) ?? -1) - (askingPrice(a) ?? -1));
  const sold = entries.filter(({ saved }) => saved.soldAt).sort((a, b) => b.saved.soldAt! - a.saved.soldAt!);
  const unpriced = selling.filter((entry) => askingPrice(entry) === null).length;

  if (selling.length + sold.length === 0) {
    return (
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyTitle>Nothing to sell yet</EmptyTitle>
          <EmptyDescription>Items that say Trade show up here. You can add others from the Items screen.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <ScrollArea className="h-full">
      <div className="relative mx-auto max-w-4xl space-y-8 p-6">
        <section className="space-y-3">
          <header className="flex items-end justify-between gap-6">
            <div>
              <h2 className="text-xl font-semibold">To sell</h2>
              <p className="text-muted-foreground">
                Type your own price if you found a better one, such as “12” or “1.5 div”.
              </p>
            </div>
            <p className="text-right">
              <span className="block text-xl font-semibold tabular-nums">{formatExalted(sum(selling.map(askingPrice)), rate)}</span>
              {unpriced > 0 && <span className="text-sm text-muted-foreground">{unpriced} without a price</span>}
            </p>
          </header>
          {selling.length > 0 ? (
            <ul className="divide-y rounded-lg bg-card">
              {selling.map((entry) => (
                <li key={entry.id} className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 px-4 py-2.5">
                  <ItemName entry={entry} />
                  <div className="flex items-center gap-3">
                    <PriceChange entry={entry} rate={rate} short />
                    <PriceInput entry={entry} rate={rate} onChange={(price) => onChange(entry.id, { price })} />
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => onChange(entry.id, { soldAt: Date.now(), soldFor: askingPrice(entry) ?? undefined })}
                    >
                      <Check /> Sold
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label={`Find ${entry.item.name} on the trade site`} title="Trade site" onClick={() => openLink(tradeSearch(entry.item, league, entry.result.stats).url)}>
                      <ExternalLink />
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label={`Take ${entry.item.name} off the sell list`} title="Take off the list" onClick={() => onChange(entry.id, { selling: false, hidden: false })}>
                      <X />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">Everything is sold.</p>
          )}
        </section>

        {sold.length > 0 && (
          <section className="space-y-3">
            <header className="flex items-end justify-between gap-6">
              <h2 className="text-xl font-semibold">Sold</h2>
              <p className="text-xl font-semibold text-keep tabular-nums">{formatExalted(sum(sold.map(({ saved }) => saved.soldFor)), rate)}</p>
            </header>
            <ul className="divide-y rounded-lg bg-card">
              {sold.map((entry) => (
                <li key={entry.id} className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 px-4 py-2">
                  <ItemName entry={entry} />
                  <span className="tabular-nums">{entry.saved.soldFor === undefined ? "No price" : formatExalted(entry.saved.soldFor, rate)}</span>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon-sm" aria-label={`Put ${entry.item.name} back on the sell list`} title="Not sold" onClick={() => onChange(entry.id, { soldAt: undefined, soldFor: undefined, selling: true })}>
                      <Undo2 />
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label={`Delete ${entry.item.name}`} title="Delete" onClick={() => onRemove(entry.id)}>
                      <X />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </ScrollArea>
  );
}

function ItemName({ entry: { item } }: { entry: Entry }) {
  return (
    <div className="min-w-0">
      <p className={cn("truncate font-medium", RARITY_TEXT[item.rarity])}>
        {item.name}
        {item.stackSize > 1 && <span className="text-muted-foreground"> ×{item.stackSize}</span>}
      </p>
      <p className="truncate text-sm text-muted-foreground">{item.baseType && item.baseType !== item.name ? item.baseType : item.itemClass}</p>
    </div>
  );
}

/** Shows the listed value until the player types a price. Emptying it goes back to that value. */
function PriceInput({ entry, rate, onChange }: { entry: Entry; rate?: number; onChange: (price: number | undefined) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const { price } = entry.saved;
  const listed = entry.result.value && formatExalted(entry.result.value.low, rate);
  const invalid = draft !== null && draft.trim() !== "" && parseExalted(draft, rate) === null;

  const finish = () => {
    if (draft !== null && !invalid) onChange(draft.trim() === "" ? undefined : parseExalted(draft, rate)!);
    setDraft(null);
  };
  return (
    <Input
      aria-label={`Your price for ${entry.item.name}`}
      aria-invalid={invalid}
      className="w-28 text-right tabular-nums"
      placeholder={listed ?? "Set a price"}
      value={draft ?? (price === undefined ? "" : formatExalted(price, rate))}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={finish}
      onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
    />
  );
}
