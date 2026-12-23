import { useEffect, useState } from "react";
import { RARITY_TEXT, VERDICTS } from "@/features/verdicts";
import { onAdvice } from "@/lib/backend";
import type { Verdict } from "@/lib/evaluate";
import type { Rarity } from "@/lib/item/types";
import { cn } from "@/lib/utils";

/** What the overlay shows. The main window works it out. */
export interface Advice {
  name: string;
  rarity: Rarity;
  verdict: Verdict;
  value: string | null;
  reason: string;
}

/** The whole content of the small window on top of the game. */
export function Overlay() {
  const [advice, setAdvice] = useState<Advice | null>(null);
  useEffect(() => onAdvice(setAdvice), []);
  if (!advice) return null;
  const verdict = VERDICTS[advice.verdict];
  return (
    <article className="m-1 space-y-1 rounded-lg border border-input bg-popover p-3">
      <div className="flex items-center justify-between gap-3">
        <p className={cn("flex items-center gap-1.5 text-lg font-semibold", verdict.text)}>
          <verdict.icon className="size-5" aria-hidden /> {verdict.label}
        </p>
        {advice.value && <p className="font-semibold tabular-nums">{advice.value}</p>}
      </div>
      <p className={cn("truncate font-medium", RARITY_TEXT[advice.rarity])}>{advice.name}</p>
      <p className="line-clamp-2 text-sm">{advice.reason}</p>
    </article>
  );
}
