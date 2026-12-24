import { toast } from "sonner";
import { NumberField } from "@/components/NumberField";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { type Advice, canWatch, errorText, showOverlay } from "@/lib/backend";
import type { Settings } from "@/lib/settings";

const EXAMPLE: Advice = {
  name: "Mageblood",
  rarity: "Unique",
  verdict: "trade",
  label: "Trade",
  value: "377 div",
  reason: "This is an example. Worth more than your trade limit.",
};

export function SettingsPage({ settings, onChange }: { settings: Settings; onChange: (change: Partial<Settings>) => void }) {
  return (
    <div className="mx-auto max-w-2xl space-y-6 p-6">
      <h2 className="text-xl font-semibold">When to trade</h2>
      <div className="space-y-5 rounded-lg bg-card p-5">
        <NumberField
          id="trade-at"
          label="Trade items worth at least"
          unit="exalted"
          hint="Cheaper uniques say Skip."
          value={settings.tradeAt}
          onChange={(tradeAt) => onChange({ tradeAt })}
        />
        <NumberField
          id="sell-anyway-at"
          label="Sell even if a build uses it, from"
          unit="divine"
          hint="Cheaper items that fit your builds say Keep."
          value={settings.sellAnywayAt}
          onChange={(sellAnywayAt) => onChange({ sellAnywayAt })}
        />
      </div>
      <h2 className="text-xl font-semibold">On top of the game</h2>
      <div className="flex items-start justify-between gap-6 rounded-lg bg-card p-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Switch id="overlay" checked={canWatch && settings.overlay} disabled={!canWatch} onCheckedChange={(overlay) => onChange({ overlay })} />
            <Label htmlFor="overlay">Show advice next to the mouse after Ctrl+C</Label>
          </div>
          <p className="text-sm text-muted-foreground">
            It goes away after a few seconds, and clicks pass through it. The game has to run in windowed or borderless mode.
            If the game still stutters when it appears, turn this off and use the Live screen on a second monitor.
          </p>
        </div>
        <Button size="sm" variant="secondary" disabled={!canWatch} onClick={() => showOverlay(EXAMPLE).catch((error) => toast.error(errorText(error)))}>
          Try it
        </Button>
      </div>
      <Button variant="outline" onClick={() => onChange({ setupDone: false })}>Open the setup guide</Button>
      <p className="text-sm text-muted-foreground">
        Prices come from poe.ninja and refresh at most once an hour. This product isn’t affiliated with or endorsed by
        Grinding Gear Games in any way.
      </p>
    </div>
  );
}
