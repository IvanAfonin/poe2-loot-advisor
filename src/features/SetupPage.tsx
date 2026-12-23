import { ArrowLeft, ArrowRight, Check, Plus } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { BuildDialog } from "@/features/BuildDialog";
import { ConnectDialog } from "@/features/ConnectDialog";
import { BuildChoice, StageChoice } from "@/features/FilterChoices";
import { RARITY_TEXT, VERDICTS } from "@/features/verdicts";
import type { GameFilter } from "@/hooks/useGameFilter";
import { canWatch, isDesktop } from "@/lib/backend";
import type { OwnBuild } from "@/lib/builds";
import type { Entry } from "@/lib/entries";
import { currentStage, type Recipe } from "@/lib/filter/recipe";
import type { Settings } from "@/lib/settings";
import { cn } from "@/lib/utils";

interface Props {
  recipe: Recipe;
  onRecipe: (change: Partial<Recipe>) => void;
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  gameFilter: GameFilter;
  /** The newest copied item. */
  last?: Entry;
  onDone: () => void;
}

/** A short guide for the first start. Every choice is a normal setting, so it can be left at any point. */
export function SetupPage({ recipe, onRecipe, settings, onSettings, gameFilter, last, onDone }: Props) {
  const [step, setStep] = useState(0);
  const [startedAt] = useState(Date.now);
  const copied = last && (last.saved.copiedAt ?? 0) >= startedAt ? last : undefined;

  const addBuild = (build: OwnBuild) => onRecipe({ ownBuilds: [...recipe.ownBuilds, build], builds: [...recipe.builds, build.id] });
  const saveFilter = async () => {
    if (await gameFilter.save()) toast.success("Filter saved");
  };

  const steps: { title: string; text: string; content: ReactNode }[] = [
    {
      title: "Which builds do you want gear for?",
      text: "Items that fit these builds say Keep, and your loot filter highlights them. Turn off the ones you don’t play.",
      content: (
        <div className="space-y-4">
          <BuildChoice recipe={recipe} onChange={onRecipe} />
          <div className="flex gap-2">
            <BuildDialog taken={recipe.ownBuilds.map(({ id }) => id)} onSave={addBuild}>
              <Button variant="secondary"><Plus /> Add your own build</Button>
            </BuildDialog>
            <Button variant="ghost" disabled={recipe.builds.length === 0} onClick={() => onRecipe({ builds: [] })}>Turn all off</Button>
          </div>
        </div>
      ),
    },
    {
      title: "Where are you in the game?",
      text: "This sets how much your loot filter hides. Change it any time on the Loot filter screen.",
      content: (
        <div className="space-y-3">
          <StageChoice recipe={recipe} onChange={onRecipe} />
          <p className="text-muted-foreground">{currentStage(recipe)?.hint ?? "You set your own limits. Pick a stage to replace them."}</p>
        </div>
      ),
    },
    {
      title: "Turn on your loot filter",
      text: "The app saves the filter where the game looks for it. You turn it on in the game.",
      content: (
        <ol className="space-y-5">
          <Task done={gameFilter.path !== null} number={1}>
            <p>Save the filter.</p>
            <Button onClick={saveFilter} disabled={!isDesktop || gameFilter.saving}>
              {gameFilter.saving ? "Saving…" : gameFilter.path ? "Save again" : "Save filter"}
            </Button>
          </Task>
          <Task number={2}>
            <p>In the game, open Options and find the item filter setting. Press reload, then choose “{recipe.name}”.</p>
          </Task>
        </ol>
      ),
    },
    {
      title: "Try it with one item",
      text: "This checks that the app can read what you copy.",
      content: (
        <ol className="space-y-5">
          <Task number={1}>
            <p>Set the game to windowed or borderless mode, so that the advice can show on top of it.</p>
          </Task>
          <Task number={2} done={canWatch && settings.watching}>
            <div className="flex items-center gap-2">
              <Switch id="setup-watching" checked={canWatch && settings.watching} disabled={!canWatch} onCheckedChange={(watching) => onSettings({ watching })} />
              <Label htmlFor="setup-watching" className="text-base font-normal">Read items when I press Ctrl+C in the game</Label>
            </div>
            {!canWatch && <p className="text-sm text-muted-foreground">This works on Windows only. Here you can paste items on the Items screen.</p>}
          </Task>
          <Task number={3} done={copied !== undefined}>
            <p>In the game, hover over an item and press Ctrl+C.</p>
            <div role="status">{copied ? <Copied entry={copied} /> : <p className="text-muted-foreground">Waiting for an item…</p>}</div>
          </Task>
        </ol>
      ),
    },
    {
      title: "You’re ready",
      text: "Put the Live screen on your second monitor. It shows your last item, what to sell and current prices.",
      content: (
        <div className="space-y-3">
          <p>If you use Claude on this computer, connect it to manage your filter and sell list by asking. You can also do that later.</p>
          <ConnectDialog />
        </div>
      ),
    },
  ];
  const { title, text, content } = steps[step];
  const isLast = step === steps.length - 1;

  // Moves screen readers and the keyboard to the new step.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [step]);

  return (
    <main className="flex h-dvh flex-col">
      <header className="flex items-center justify-between px-8 py-5">
        <p className="font-semibold">Set up PoE2 Loot Advisor</p>
        {!isLast && <Button variant="ghost" onClick={onDone}>Skip setup</Button>}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <section aria-labelledby="setup-title" className="mx-auto max-w-2xl space-y-8 px-8 py-10">
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">Step {step + 1} of {steps.length}</p>
            <h1 id="setup-title" ref={heading} tabIndex={-1} className="text-3xl font-semibold text-balance outline-none">{title}</h1>
            <p className="text-lg text-muted-foreground text-pretty">{text}</p>
          </div>
          {content}
        </section>
      </div>
      <footer className="border-t bg-card">
        <div className="mx-auto flex max-w-2xl justify-between px-8 py-4">
          <Button variant="outline" size="lg" className={cn(step === 0 && "invisible")} onClick={() => setStep(step - 1)}><ArrowLeft /> Back</Button>
          {isLast ? (
            <Button size="lg" onClick={onDone}>Open the Live screen</Button>
          ) : (
            <Button size="lg" onClick={() => setStep(step + 1)}>Next <ArrowRight /></Button>
          )}
        </div>
      </footer>
    </main>
  );
}

function Task({ number, done = false, children }: { number: number; done?: boolean; children: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full border border-input text-sm font-semibold", done && "border-keep text-keep")}>
        {done ? <Check className="size-4" aria-label="Done" /> : number}
      </span>
      <div className="space-y-2.5 pt-0.5">{children}</div>
    </li>
  );
}

function Copied({ entry: { item, result } }: { entry: Entry }) {
  const verdict = VERDICTS[result.verdict];
  return (
    <p className="rounded-lg bg-card px-4 py-3">
      <span className={cn("font-semibold", RARITY_TEXT[item.rarity])}>{item.name}</span>{" "}
      <span className={cn("font-semibold", verdict.text)}>{verdict.label}.</span> {result.reason}
    </p>
  );
}
