import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface Props {
  id: string;
  label: string;
  unit?: string;
  hint?: string;
  value: number;
  min?: number;
  max?: number;
  /** Only accept whole numbers. */
  whole?: boolean;
  onChange: (value: number) => void;
}

/** A number input that saves only valid values, so it can be empty while typing. */
export function NumberField({ id, label, unit, hint, value, min = 0, max, whole = false, onChange }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const valid = (text: string) => text.trim() !== "" && Number(text) >= min && (max === undefined || Number(text) <= max) && (!whole || Number.isInteger(Number(text)));

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step="any"
          className="w-28 tabular-nums"
          value={draft ?? value}
          aria-invalid={draft !== null && !valid(draft)}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(event) => {
            setDraft(event.target.value);
            if (valid(event.target.value)) onChange(Number(event.target.value));
          }}
          onBlur={() => setDraft(null)}
        />
        {unit && <span className="text-sm text-muted-foreground">{unit}</span>}
      </div>
      {hint && <p id={`${id}-hint`} className="text-sm text-muted-foreground">{hint}</p>}
    </div>
  );
}
