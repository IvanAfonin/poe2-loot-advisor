import { describe, expect, test } from "bun:test";
import gear from "@/data/gear.json";
import itemClasses from "@/data/item-classes.json";
import labels from "@/data/stats.json";
import { BUILDS, fromOwn, ownBuildId, readGuide } from "@/lib/builds";
import { evaluate } from "@/lib/evaluate";
import { parseItem } from "@/lib/item/parse";
import { STATS } from "@/lib/item/stats";
import * as items from "./items";

const GUIDE = `Weapon: a spear with high flat lightning damage, attack speed and + to level of all projectile skills. Off-hand: buckler.
Armour pieces: evasion body with life. Uniques: Mageblood, Yoke of Suffering. Later get critical hit chance and crit damage.`;

describe("own builds", () => {
  test("reads gear, defences, stats and uniques from a guide", () => {
    const found = readGuide(GUIDE);
    expect(found.gear).toEqual(["Spears", "Bucklers"]);
    expect(found.defences).toEqual(["ev"]);
    expect(found.stats.sort()).toEqual(["attackSpeed", "critChance", "critDamage", "flatElemental", "life", "projectileLevels"]);
    expect(found.uniques.sort()).toEqual(["Mageblood", "Yoke of Suffering"]);
  });

  test("understands other ways to write item classes", () => {
    expect(readGuide("a two-handed sword, one hand mace or a staff").gear).toEqual(["One Hand Maces", "Staves", "Two Hand Swords"]);
    expect(readGuide("quarterstaff and crossbow").gear).toEqual(["Crossbows", "Quarterstaves"]);
  });

  test("makes the advice keep gear for it", () => {
    const own = fromOwn({ id: "own-a", name: "My bow", gear: ["Bows"], defences: ["ev"], stats: ["projectileLevels", "attackSpeed"], uniques: ["Mageblood"] });
    const rules = { tradeAt: 5, sellAnywayAt: 300 };
    expect(evaluate(parseItem(items.strongBow)!, [own], null, rules)).toMatchObject({ verdict: "keep", reason: expect.stringContaining("My bow") });
    expect(evaluate(parseItem(items.mageblood)!, [own], null, rules).verdict).toBe("keep");
  });

  test("ids don't repeat", () => {
    expect(ownBuildId("Spear Amazon!", [])).toBe("own-spear-amazon");
    expect(ownBuildId("Spear Amazon", ["own-spear-amazon"])).toBe("own-spear-amazon-2");
  });
});

test("the shared data files agree", () => {
  expect(Object.keys(labels)).toEqual(Object.keys(STATS));
  const classes = [...gear.weapons, ...gear.offhands];
  for (const name of classes) expect(itemClasses).toContain(name);
  for (const build of BUILDS) for (const name of [...build.weapons, ...build.offhands]) expect(classes).toContain(name);
});
