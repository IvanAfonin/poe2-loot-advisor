import { Coins, Eye, type LucideIcon, Search, Shield, Trash2 } from "lucide-react";
import type { Verdict } from "@/lib/evaluate";
import type { Rarity } from "@/lib/item/types";

export const VERDICTS: Record<Verdict, { label: string; icon: LucideIcon; text: string; bar: string }> = {
  trade: { label: "Trade", icon: Coins, text: "text-trade", bar: "bg-trade" },
  check: { label: "Check price", icon: Search, text: "text-check", bar: "bg-check" },
  keep: { label: "Keep", icon: Shield, text: "text-keep", bar: "bg-keep" },
  identify: { label: "Identify", icon: Eye, text: "text-identify", bar: "bg-identify" },
  skip: { label: "Skip", icon: Trash2, text: "text-skip", bar: "bg-skip" },
};

export const VERDICT_ORDER = Object.keys(VERDICTS) as Verdict[];

export const RARITY_TEXT: Record<Rarity, string> = {
  Normal: "text-foreground",
  Magic: "text-rarity-magic",
  Rare: "text-rarity-rare",
  Unique: "text-rarity-unique",
  Currency: "text-rarity-currency",
  Gem: "text-rarity-gem",
  Other: "text-foreground",
};
