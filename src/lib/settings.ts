export interface Settings {
  league: string;
  watching: boolean;
  /** Show the advice on top of the game after Ctrl+C. */
  overlay: boolean;
  /** Exalted Orbs. */
  tradeAt: number;
  /** Divine Orbs. */
  sellAnywayAt: number;
}

export const DEFAULT_SETTINGS: Settings = {
  league: "Conquerors of Wraeclast",
  watching: true,
  overlay: true,
  tradeAt: 5,
  sellAnywayAt: 1,
};
