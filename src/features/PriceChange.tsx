import { TrendingDown, TrendingUp } from "lucide-react";
import { changeOf, type Entry } from "@/lib/entries";
import { formatExalted } from "@/lib/prices";
import { cn } from "@/lib/utils";

/** How the price moved since the item was copied. Shows nothing when it hardly did. */
export function PriceChange({ entry, rate, short = false }: { entry: Entry; rate?: number; short?: boolean }) {
  const { first } = entry.saved;
  const change = changeOf(entry, rate);
  if (change === null) return null;
  const up = change > 0;
  const Icon = up ? TrendingUp : TrendingDown;
  const percent = `${Math.round(Math.abs(change) * 100)}%`;
  const before = formatExalted(first!.exalted, first!.rate);
  return (
    <span className={cn("inline-flex items-center gap-1 text-sm font-medium whitespace-nowrap", up ? "text-keep" : "text-destructive")} title={`${before} when you copied it`}>
      <Icon className="size-3.5" aria-hidden />
      <span className="sr-only">{up ? "Up" : "Down"}</span> {percent}
      {!short && <span className="font-normal text-muted-foreground">from {before} when you copied it</span>}
    </span>
  );
}
