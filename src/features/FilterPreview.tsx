import { useEffect, useMemo, useState } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { loadBase } from "@/hooks/useGameFilter";
import type { Build } from "@/lib/builds";
import { type PreviewDrop, previewDrops } from "@/lib/filter/preview";
import { currentStage, type Recipe } from "@/lib/filter/recipe";
import { type Drop, type Look, lookOf, parseFilter } from "@/lib/filter/simulate";

const DEFAULT_TEXT: Record<Drop["rarity"], string> = {
  Normal: "rgb(200 200 200)",
  Magic: "rgb(136 136 255)",
  Rare: "rgb(255 255 119)",
  Unique: "rgb(175 96 37)",
};

/** Shows how sample drops look with the current filter, NeverSink's rules included. */
export function FilterPreview({ recipe, builds, rules }: { recipe: Recipe; builds: Build[]; rules: string }) {
  const [base, setBase] = useState<ReturnType<typeof parseFilter> | null>(null);
  useEffect(() => {
    let current = true;
    void loadBase(recipe.strictness).then((text) => current && setBase(parseFilter(text)));
    return () => {
      current = false;
    };
  }, [recipe.strictness]);

  const level = currentStage(recipe)?.areaLevel ?? 80;
  const drops = useMemo(() => {
    if (!base) return [];
    const blocks = [...parseFilter(rules), ...base];
    return previewDrops(builds, recipe.rules, level).map((item) => ({ ...item, look: lookOf(item.drop, blocks) }));
  }, [base, rules, builds, recipe.rules, level]);
  const visible = drops.filter(({ look }) => look.visible);
  const hidden = drops.filter(({ look }) => !look.visible);

  return (
    <ScrollArea className="min-h-0 bg-ground">
      <section aria-label="Preview" className="space-y-6 p-6">
        <div>
          <h2 className="text-lg font-semibold">Preview</h2>
          <p className="text-sm text-muted-foreground">Sample drops in a level {level} area. It changes as you edit.</p>
        </div>
        <ul className="flex flex-wrap items-center gap-1.5">
          {visible.map((item) => <li key={`${item.drop.rarity} ${item.label}`}><DropLabel {...item} /></li>)}
        </ul>
        {hidden.length > 0 && (
          <div className="space-y-1">
            <h3 className="font-semibold">Hidden</h3>
            <p className="text-sm text-muted-foreground">{hidden.map(({ label, drop }) => `${label}${drop.rarity === "Normal" ? "" : ` (${drop.rarity.toLowerCase()})`}`).join(", ")}</p>
          </div>
        )}
      </section>
    </ScrollArea>
  );
}

function DropLabel({ label, drop, look }: PreviewDrop & { look: Look }) {
  return (
    <span
      className="inline-block border px-2 py-0.5 leading-snug whitespace-nowrap"
      style={{
        // The game's sizes run from 18 to 45. Scaled down so that labels fit the panel.
        fontSize: `${Math.max(11, look.fontSize * 0.36)}px`,
        color: look.text ?? DEFAULT_TEXT[drop.rarity],
        borderColor: look.border ?? "transparent",
        backgroundColor: look.background ?? "rgb(0 0 0 / 0.8)",
      }}
    >
      {label}
    </span>
  );
}
