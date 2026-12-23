export type Rarity = "Normal" | "Magic" | "Rare" | "Unique" | "Currency" | "Gem" | "Other";

export type ModSource =
  | "implicit"
  | "prefix"
  | "suffix"
  | "unique"
  | "rune"
  | "enchant"
  | "explicit";

export interface Mod {
  /** The line as the game shows it, without roll ranges. */
  text: string;
  /** The same line with every number replaced by `#`, used to recognise the stat. */
  template: string;
  values: number[];
  source: ModSource;
  /** 1 is the best tier. Known only when the game includes modifier details. */
  tier?: number;
}

export interface Item {
  /** Exactly what was copied from the game. */
  raw: string;
  itemClass: string;
  rarity: Rarity;
  name: string;
  /** Null when the base is not in the bundled data. */
  baseType: string | null;
  itemLevel?: number;
  waystoneTier?: number;
  stackSize: number;
  quality: number;
  sockets: number;
  identified: boolean;
  corrupted: boolean;
  mirrored: boolean;
  exceptional: boolean;
  /** Average damage per second, from the damage lines and attack speed. */
  dps?: { physical: number; elemental: number; total: number };
  mods: Mod[];
}
