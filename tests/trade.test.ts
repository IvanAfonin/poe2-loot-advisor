import { describe, expect, test } from "bun:test";
import { parseItem } from "@/lib/item/parse";
import { readStats } from "@/lib/item/stats";
import { tradeSearch } from "@/lib/trade";
import * as items from "./items";

const search = (text: string) => {
  const item = parseItem(text)!;
  const result = tradeSearch(item, "Conquerors of Wraeclast", readStats(item.mods));
  const q = new URL(result.url).searchParams.get("q");
  return { ...result, query: q ? JSON.parse(q).query : null };
};

describe("tradeSearch", () => {
  test("looks for similar rare armour by its best modifiers", () => {
    const { query, url } = search(items.strongBody);
    expect(url).toStartWith("https://www.pathofexile.com/trade2/search/poe2/Conquerors%20of%20Wraeclast?q=");
    expect(query.filters.type_filters.filters.category.option).toBe("armour.chest");
    expect(query.stats[0].filters.length).toBeGreaterThan(1);
    expect(query.stats[0].filters.length).toBeLessThanOrEqual(4);
  });

  test("looks for weapons by damage per second", () => {
    const { query, looksFor } = search(items.strongBow);
    expect(query.filters.equipment_filters.filters.dps.min).toBeGreaterThan(100);
    expect(query.stats[0].filters.length).toBeLessThanOrEqual(2);
    expect(looksFor[0]).toEndWith("DPS");
  });

  test("adds elemental resistances together", () => {
    const { query } = search(
      "Item Class: Rings\nRarity: Rare\nDoom Loop\nSapphire Ring\n--------\nItem Level: 80\n--------\n+30% to Cold Resistance (implicit)\n--------\n+40% to Fire Resistance\n+20% to Cold Resistance\n+100 to maximum Life",
    );
    expect(query.stats[0].filters).toContainEqual({ id: "pseudo.pseudo_total_elemental_resistance", value: { min: 51 } });
    expect(query.stats[0].filters).toContainEqual({ id: "explicit.stat_3299347043", value: { min: 85 } });
    expect(query.stats[0].filters).toHaveLength(2);
  });

  test("looks for uniques and currency by name", () => {
    expect(search(items.mageblood).query).toMatchObject({ name: "Mageblood", type: "Utility Belt" });
    expect(search(items.divines).query.type).toBe("Divine Orb");
    expect(search(items.uncutGem).query).toMatchObject({ type: expect.stringMatching(/^Uncut \w+ Gem$/), filters: { misc_filters: {} } });
  });

  test("keeps links short enough for Windows to open", () => {
    for (const text of Object.values(items)) expect(search(text).url.length).toBeLessThan(2000);
  });
});
