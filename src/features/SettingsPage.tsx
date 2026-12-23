import { NumberField } from "@/components/NumberField";
import type { Settings } from "@/lib/settings";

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
      <p className="text-sm text-muted-foreground">
        Prices come from poe.ninja and refresh at most once an hour. This product isn’t affiliated with or endorsed by
        Grinding Gear Games in any way.
      </p>
    </div>
  );
}
