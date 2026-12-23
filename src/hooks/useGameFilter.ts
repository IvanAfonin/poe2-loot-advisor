import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { errorText, isDesktop, saveFilter } from "@/lib/backend";
import type { Build } from "@/lib/builds";
import { assembleFilter, generateRules } from "@/lib/filter/generate";
import type { Recipe, Strictness } from "@/lib/filter/recipe";
import type { PriceBook } from "@/lib/prices";

const FILES = import.meta.glob<string>("@/assets/filters/*.filter", { query: "?raw", import: "default" });

export async function loadBase(strictness: Strictness): Promise<string> {
  const load = FILES[`/src/assets/filters/${strictness}.filter`];
  if (!load) throw new Error(`The ${strictness} filter is missing from this build.`);
  return load();
}

interface Options {
  recipe: Recipe;
  builds: Build[];
  prices: PriceBook | null;
  /** False while the recipe or prices are loading, so a half-ready filter is never saved. */
  ready: boolean;
}

/** Builds the filter from the recipe and writes it to the game's folder. */
export function useGameFilter({ recipe, builds, prices, ready }: Options) {
  const rules = useMemo(() => generateRules(recipe, builds, prices), [recipe, builds, prices]);
  const [saving, setSaving] = useState(false);
  const [path, setPath] = useState<string | null>(null);
  const [needsReload, setNeedsReload] = useState(false);
  const written = useRef<string | null>(null);

  const key = `${recipe.name}\n${recipe.strictness}\n${rules}`;
  const save = useCallback(async () => {
    setSaving(true);
    try {
      const text = assembleFilter(rules, await loadBase(recipe.strictness), recipe, builds, prices);
      setPath(await saveFilter(recipe.name, text));
      written.current = key;
      setNeedsReload(true);
      return true;
    } catch (error) {
      toast.error(errorText(error), { id: "save-filter" });
      return false;
    } finally {
      setSaving(false);
    }
  }, [rules, recipe, builds, prices, key]);

  useEffect(() => {
    if (!isDesktop || !ready || !recipe.autoSave || written.current === key) return;
    const timer = setTimeout(save, 600);
    return () => clearTimeout(timer);
  }, [ready, recipe.autoSave, key, save]);

  return { rules, save, saving, path, needsReload, dismissReload: () => setNeedsReload(false) };
}

export type GameFilter = ReturnType<typeof useGameFilter>;
