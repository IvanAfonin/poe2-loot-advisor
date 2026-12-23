import builds from "@/data/builds.json";
import type { StatKey } from "@/lib/item/stats";
import type { Defence } from "@/lib/gameData";

export interface Build {
  id: string;
  name: string;
  ascendancy: string;
  /** Share of level 90+ softcore trade characters playing this ascendancy, in percent. */
  share: number;
  summary: string;
  /** Item classes this build wields, exactly as the game names them. */
  weapons: string[];
  offhands: string[];
  /** Armour made only of these defences fits the build. */
  defences: Defence[];
  /** Whether weapon damage per second matters. */
  usesWeaponDamage: boolean;
  /** Stats that make an item interesting to this build in particular, with their weight. */
  stats: Partial<Record<StatKey, number>>;
  uniques: string[];
  guide: { label: string; url: string; note?: string };
}

/** When and where the ladder shares below were read. */
export const LADDER = {
  date: "2026-12-21",
  source: "https://mgn.gg/poe2/meta-movers",
};

/** The list lives in JSON because the MCP server, written in Rust, reads it too. */
export const BUILDS = builds as Build[];
