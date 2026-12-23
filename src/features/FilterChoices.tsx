import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { BUILDS, fromOwn } from "@/lib/builds";
import { currentStage, type Recipe, STAGES } from "@/lib/filter/recipe";

interface Props {
  recipe: Recipe;
  onChange: (change: Partial<Recipe>) => void;
}

/** The chosen option in a row. */
export const CHOICE = "data-[state=on]:bg-selected data-[state=on]:text-selected-foreground";

export function StageChoice({ recipe, onChange }: Props) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      spacing={0}
      aria-label="Where you are"
      value={currentStage(recipe)?.id ?? ""}
      onValueChange={(id) => {
        const stage = STAGES.find((other) => other.id === id);
        if (stage) onChange({ strictness: stage.strictness, highlightAt: stage.highlightAt, minItemLevel: stage.minItemLevel });
      }}
    >
      {STAGES.map(({ id, label }) => <ToggleGroupItem key={id} value={id} className={CHOICE}>{label}</ToggleGroupItem>)}
    </ToggleGroup>
  );
}

export function BuildChoice({ recipe, onChange }: Props) {
  const toggle = (id: string) =>
    onChange({ builds: recipe.builds.includes(id) ? recipe.builds.filter((other) => other !== id) : [...recipe.builds, id] });
  return (
    <div className="flex flex-wrap gap-2">
      {[...recipe.ownBuilds.map(fromOwn), ...BUILDS].map((build) => {
        const on = recipe.builds.includes(build.id);
        return (
          <Button
            key={build.id}
            size="sm"
            variant="outline"
            className="aria-pressed:border-primary aria-pressed:bg-selected aria-pressed:text-selected-foreground dark:aria-pressed:border-primary dark:aria-pressed:bg-selected"
            aria-pressed={on}
            onClick={() => toggle(build.id)}
          >
            {on && <Check />}
            {build.ascendancy ? <>{build.ascendancy} <span className="font-normal opacity-85">{build.name}</span></> : build.name}
          </Button>
        );
      })}
    </div>
  );
}
