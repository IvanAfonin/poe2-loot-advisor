import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { errorText, isDesktop, loadRecipe, onRecipeChanged, saveRecipe } from "@/lib/backend";
import { BUILDS } from "@/lib/builds";
import type { Recipe } from "@/lib/filter/recipe";

/** The same defaults as in recipe.rs. Shown until the saved recipe has loaded. */
const DEFAULT_RECIPE: Recipe = {
  name: "Loot Advisor",
  strictness: "semi-strict",
  builds: BUILDS.map((build) => build.id),
  ownBuilds: [],
  highlightAt: 10,
  minItemLevel: 75,
  resources: {},
  rules: [],
  autoSave: false,
};

/** The filter recipe. It is stored by the desktop side and can change from outside at any time. */
export function useRecipe() {
  const [recipe, setRecipe] = useState(DEFAULT_RECIPE);
  const [loaded, setLoaded] = useState(!isDesktop);
  const current = useRef(recipe);

  const show = useCallback((next: Recipe) => {
    current.current = next;
    setRecipe(next);
  }, []);

  const replace = useCallback(
    (next: Recipe) => {
      const before = current.current;
      show(next);
      if (!isDesktop) return;
      saveRecipe(next).catch((error) => {
        // Undo it, unless something newer has replaced it already.
        if (current.current === next) show(before);
        toast.error(errorText(error));
      });
    },
    [show],
  );
  const change = useCallback((part: Partial<Recipe>) => replace({ ...current.current, ...part }), [replace]);

  useEffect(() => {
    if (!isDesktop) return;
    loadRecipe()
      .then(show, (error) => toast.error(`Your saved filter couldn’t be read, so this is the default one. ${errorText(error)}`))
      .finally(() => setLoaded(true));
    return onRecipeChanged((next) => {
      const before = current.current;
      show(next);
      toast("An AI app changed your loot filter", {
        id: "outside-change",
        duration: 15_000,
        action: { label: "Undo", onClick: () => replace(before) },
      });
    });
  }, [show, replace]);

  return { recipe, loaded, change };
}
