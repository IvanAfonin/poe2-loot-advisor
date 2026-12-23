export interface Settings {
  league: string;
  watching: boolean;
  /** Exalted Orbs. */
  tradeAt: number;
  /** Divine Orbs. */
  sellAnywayAt: number;
}

export const DEFAULT_SETTINGS: Settings = {
  league: "Conquerors of Wraeclast",
  watching: true,
  tradeAt: 5,
  sellAnywayAt: 1,
};
