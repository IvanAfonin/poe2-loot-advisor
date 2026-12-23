import { BUILDS } from "@/lib/builds";
import type { Strictness } from "@/lib/filter/generate";

export interface Settings {
  league: string;
  watching: boolean;
  buildIds: string[];
  /** Exalted Orbs. */
  tradeAt: number;
  /** Divine Orbs. */
  sellAnywayAt: number;
  filterName: string;
  strictness: Strictness;
  /** Exalted Orbs. */
  highlightAt: number;
  minItemLevel: number;
}

export const DEFAULT_SETTINGS: Settings = {
  league: "Conquerors of Wraeclast",
  watching: true,
  buildIds: BUILDS.map((build) => build.id),
  tradeAt: 5,
  sellAnywayAt: 1,
  filterName: "Loot Advisor",
  strictness: "semi-strict",
  highlightAt: 10,
  minItemLevel: 75,
};
