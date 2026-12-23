import { X } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Toggle } from "@/components/ui/toggle";
import { DEFENCES, OFFHANDS, type OwnBuild, ownBuildId, readGuide, WEAPONS } from "@/lib/builds";
import { uniqueNames } from "@/lib/gameData";
import { STATS, type StatKey } from "@/lib/item/stats";

const EMPTY: OwnBuild = { id: "", name: "", gear: [], defences: [], stats: [], uniques: [] };
const merge = <T,>(a: T[], b: T[]) => [...new Set([...a, ...b])];

interface Props {
  /** The build to edit. Leave it out to add one. */
  build?: OwnBuild;
  taken: string[];
  onSave: (build: OwnBuild) => void;
  /** The button that opens the dialog. */
  children: ReactNode;
}

export function BuildDialog({ build, taken, onSave, children }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-3rem)] overflow-y-auto sm:max-w-2xl">
        <BuildForm
          initial={build ?? EMPTY}
          onSave={(next) => {
            onSave({ ...next, name: next.name.trim(), id: next.id || ownBuildId(next.name, taken) });
            setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function BuildForm({ initial, onSave }: { initial: OwnBuild; onSave: (build: OwnBuild) => void }) {
  const [build, setBuild] = useState(initial);
  const [guide, setGuide] = useState("");
  const isNew = !initial.id;
  const change = (part: Partial<OwnBuild>) => setBuild((old) => ({ ...old, ...part }));

  const fill = () => {
    const found = readGuide(guide);
    const count = found.gear.length + found.defences.length + found.stats.length + found.uniques.length;
    if (count === 0) {
      toast.error("Nothing recognised. Paste the part that lists gear or stats.");
      return;
    }
    setBuild((old) => ({
      ...old,
      gear: merge(old.gear, found.gear),
      defences: merge(old.defences, found.defences),
      stats: merge(old.stats, found.stats),
      uniques: merge(old.uniques, found.uniques),
    }));
  };

  const empty = build.gear.length + build.stats.length + build.uniques.length === 0;
  return (
    <>
      <DialogHeader>
        <DialogTitle>{isNew ? "Add a build" : "Edit build"}</DialogTitle>
        <DialogDescription>The app keeps gear for it and highlights it in your loot filter.</DialogDescription>
      </DialogHeader>
      <div className="space-y-5">
        <div className="space-y-1.5">
          <Label htmlFor="build-name">Name</Label>
          <Input id="build-name" maxLength={60} placeholder="Lightning Spear" value={build.name} onChange={(event) => change({ name: event.target.value })} />
        </div>
        {isNew && (
          <div className="space-y-1.5">
            <Label htmlFor="build-guide">Build guide (optional)</Label>
            <Textarea
              id="build-guide"
              className="h-24"
              placeholder="Paste the gear part of a guide, or a list of stats"
              value={guide}
              onChange={(event) => setGuide(event.target.value)}
            />
            <Button size="sm" variant="secondary" disabled={!guide.trim()} onClick={fill}>Fill in from this text</Button>
          </div>
        )}
        <Choices label="Weapons and off-hand" options={[...WEAPONS, ...OFFHANDS].map((id) => ({ id, label: id }))} value={build.gear} onChange={(gear) => change({ gear })} />
        <Choices label="Armour type" options={DEFENCES} value={build.defences} onChange={(defences) => change({ defences })} />
        <Choices
          label="Stats that matter most"
          options={(Object.keys(STATS) as StatKey[]).map((id) => ({ id, label: STATS[id].label }))}
          value={build.stats}
          onChange={(stats) => change({ stats })}
        />
        <Uniques value={build.uniques} onChange={(uniques) => change({ uniques })} />
      </div>
      <DialogFooter>
        <DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose>
        <Button disabled={!build.name.trim() || empty} onClick={() => onSave(build)}>{isNew ? "Add build" : "Save build"}</Button>
      </DialogFooter>
    </>
  );
}

function Choices<T extends string>({ label, options, value, onChange }: { label: string; options: { id: T; label: string }[]; value: T[]; onChange: (value: T[]) => void }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="space-y-1.5">
      <p id={id} className="text-sm font-medium">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => (
          <Toggle
            key={option.id}
            size="sm"
            variant="outline"
            className="font-normal data-[state=on]:border-primary data-[state=on]:bg-selected data-[state=on]:text-selected-foreground"
            pressed={value.includes(option.id)}
            onPressedChange={(on) => onChange(on ? [...value, option.id] : value.filter((other) => other !== option.id))}
          >
            {option.label}
          </Toggle>
        ))}
      </div>
    </div>
  );
}

function Uniques({ value, onChange }: { value: string[]; onChange: (value: string[]) => void }) {
  const [text, setText] = useState("");
  const id = useId();
  const add = () => {
    const name = uniqueNames().find((known) => known.toLowerCase() === text.trim().toLowerCase());
    if (!name) {
      toast.error("Pick a unique from the list.");
      return;
    }
    onChange(merge(value, [name]));
    setText("");
  };
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Uniques it uses</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          list={`${id}-names`}
          placeholder="Name of a unique"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && text.trim() && add()}
        />
        <datalist id={`${id}-names`}>{uniqueNames().map((name) => <option key={name} value={name} />)}</datalist>
        <Button variant="outline" disabled={!text.trim()} onClick={add}>Add</Button>
      </div>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((name) => (
            <li key={name}>
              <Button size="sm" variant="secondary" className="text-rarity-unique" aria-label={`Remove ${name}`} onClick={() => onChange(value.filter((other) => other !== name))}>
                {name} <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
