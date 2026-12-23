/**
 * A small version of the game's filter engine, for the preview. It covers the conditions and
 * styles that our rules and NeverSink's PoE2 filter use.
 */
export interface Drop {
  baseType: string;
  itemClass: string;
  rarity: "Normal" | "Magic" | "Rare" | "Unique";
  /** Number and yes/no conditions, by filter keyword. Missing numbers are 0 and flags are false. */
  properties?: Record<string, number | boolean>;
}

export interface Look {
  visible: boolean;
  fontSize: number;
  text: string | null;
  border: string | null;
  background: string | null;
  /** The comment on the rule that decided. */
  rule: string | null;
}

interface Block {
  show: boolean;
  comment: string;
  conditions: ((drop: Drop) => boolean)[];
  styles: [string, string][];
  continues: boolean;
}

const STYLES = new Set(["SetFontSize", "SetTextColor", "SetBorderColor", "SetBackgroundColor"]);
const IGNORED = /^(PlayAlertSound|PlayAlertSoundPositional|CustomAlertSound|CustomAlertSoundOptional|DisableDropSound|EnableDropSound|DisableDropSoundIfAlertSound|EnableDropSoundIfAlertSound|PlayEffect|MinimapIcon)$/;
const RARITIES = ["Normal", "Magic", "Rare", "Unique"];

function compare(actual: number, operator: string, expected: number): boolean {
  switch (operator) {
    case ">=": return actual >= expected;
    case "<=": return actual <= expected;
    case ">": return actual > expected;
    case "<": return actual < expected;
    case "!": return actual !== expected;
    default: return actual === expected;
  }
}

function condition(keyword: string, rest: string): (drop: Drop) => boolean {
  const [, operator = "", list] = rest.match(/^(>=|<=|==|=|>|<|!)?\s*(.*)$/)!;
  const values = (list.match(/"[^"]*"|\S+/g) ?? []).map((value) => value.replace(/"/g, ""));

  if (keyword === "BaseType" || keyword === "Class") {
    return (drop) => {
      const actual = keyword === "Class" ? drop.itemClass : drop.baseType;
      return values.some((value) => (operator === "==" ? actual === value : actual.includes(value)));
    };
  }
  if (keyword === "Rarity") {
    return (drop) =>
      operator && operator !== "==" && operator !== "="
        ? compare(RARITIES.indexOf(drop.rarity), operator, RARITIES.indexOf(values[0]))
        : values.includes(drop.rarity);
  }
  if (/^(True|False)$/i.test(values[0] ?? "")) {
    const expected = /^true$/i.test(values[0]);
    return (drop) => Boolean(drop.properties?.[keyword]) === expected;
  }
  if (values.length === 1 && Number.isFinite(Number(values[0]))) {
    return (drop) => compare(Number(drop.properties?.[keyword] ?? 0), operator, Number(values[0]));
  }
  // Modifier lists and other conditions that preview drops never meet.
  return () => false;
}

export function parseFilter(text: string): Block[] {
  const blocks: Block[] = [];
  let current: Block | null = null;
  for (const line of text.split(/\r?\n/)) {
    const [code, comment = ""] = line.split(/#(.*)/s);
    const [, keyword, rest = ""] = code.trim().match(/^(\S+)\s*(.*)$/) ?? [];
    if (!keyword) continue;
    if (keyword === "Show" || keyword === "Hide") {
      current = { show: keyword === "Show", comment: comment.trim(), conditions: [], styles: [], continues: false };
      blocks.push(current);
    } else if (!current) {
      continue;
    } else if (keyword === "Continue") {
      current.continues = true;
    } else if (STYLES.has(keyword)) {
      current.styles.push([keyword, rest]);
    } else if (!IGNORED.test(keyword)) {
      current.conditions.push(condition(keyword, rest));
    }
  }
  return blocks;
}

function color(value: string): string {
  const [red, green, blue, alpha = "255"] = value.trim().split(/\s+/);
  return `rgb(${red} ${green} ${blue} / ${(Number(alpha) / 255).toFixed(2)})`;
}

/** Decides how a drop looks. Drops that no rule matches are shown, as in the game. */
export function lookOf(drop: Drop, blocks: Block[]): Look {
  const look: Look = { visible: true, fontSize: 32, text: null, border: null, background: null, rule: null };
  for (const block of blocks) {
    if (!block.conditions.every((matches) => matches(drop))) continue;
    look.visible = block.show;
    for (const [keyword, value] of block.styles) {
      if (keyword === "SetFontSize") look.fontSize = Number(value);
      else if (keyword === "SetTextColor") look.text = color(value);
      else if (keyword === "SetBorderColor") look.border = color(value);
      else look.background = color(value);
    }
    if (!block.continues) return { ...look, rule: block.comment };
  }
  return look;
}
