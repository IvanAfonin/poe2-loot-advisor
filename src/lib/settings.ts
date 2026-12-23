/** Blocks next to the last copied item on the live screen. The player picks which ones to see. */
export const BLOCKS = [
  { id: "sell", label: "Sell now", column: 0 },
  { id: "prices", label: "Exchange rates", column: 0 },
  { id: "session", label: "This session", column: 1 },
  { id: "pickup", label: "Worth picking up", column: 1 },
  { id: "shopping", label: "Build shopping list", column: 1 },
  { id: "movers", label: "Moved most", column: 0 },
] as const;
export type BlockId = (typeof BLOCKS)[number]["id"];

export interface Settings {
  /** False until the setup guide was finished or skipped. */
  setupDone: boolean;
  league: string;
  watching: boolean;
  /** Show the advice on top of the game after Ctrl+C. */
  overlay: boolean;
  /** Items whose price the live screen shows. */
  watched: string[];
  /** Blocks on the live screen. */
  blocks: BlockId[];
  /** Exalted Orbs. */
  tradeAt: number;
  /** Divine Orbs. */
  sellAnywayAt: number;
}

export const DEFAULT_SETTINGS: Settings = {
  setupDone: false,
  league: "Conquerors of Wraeclast",
  watching: true,
  overlay: true,
  blocks: ["sell", "prices", "pickup", "session"],
  watched: ["Divine Orb", "Chaos Orb", "Orb of Annulment", "Fracturing Orb", "Perfect Exalted Orb", "Perfect Chaos Orb"],
  tradeAt: 5,
  sellAnywayAt: 1,
};
