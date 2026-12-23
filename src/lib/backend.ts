import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { Advice } from "@/features/Overlay";
import type { Recipe } from "@/lib/filter/recipe";
import type { ItemChange } from "@/lib/share";
import type { League, Prices } from "@/lib/prices";

/** False when the UI runs in a plain browser with `bun run dev`. Only pasting works there. */
export const isDesktop = isTauri();

/** True in the small window on top of the game, which runs the same code. */
export const isOverlay = isDesktop && getCurrentWindow().label === "overlay";

/** Reading copied items needs the Windows version. Elsewhere, items are pasted. */
export const canWatch = isDesktop && navigator.userAgent.includes("Windows");

function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!isDesktop) return Promise.reject(new Error("This needs the desktop app."));
  return invoke<T>(command, args);
}

export const fetchLeagues = () => call<League[]>("fetch_leagues");
export const fetchPrices = (league: string) => call<Prices>("fetch_prices", { league });
export const saveFilter = (name: string, contents: string) => call<string>("save_filter", { name, contents });

export function setWatching(enabled: boolean): void {
  if (canWatch) void invoke("set_watching", { enabled });
}

export const loadRecipe = () => call<Recipe>("load_recipe");
export const saveRecipe = (recipe: Recipe) => call<void>("save_recipe", { recipe });
/** Shows advice next to the mouse pointer for a few seconds, on top of the game. */
export const showOverlay = (advice: Advice) => call<void>("show_overlay", { advice });
export const onAdvice = (handler: (advice: Advice) => void) => on("advice", handler);
/** Shares the copied items with a connected AI app. */
export const publishItems = (items: unknown) => call<void>("publish_items", { items });
export const takeItemChanges = () => call<ItemChange[]>("take_item_changes");
export const onItemChanges = (handler: () => void) => on("item-changes", handler);
export const mcpProgram = () => call<string>("mcp_program");

function on<T>(event: string, handler: (payload: T) => void): () => void {
  if (!isDesktop) return () => {};
  const unlisten = listen<T>(event, ({ payload }) => handler(payload));
  return () => void unlisten.then((stop) => stop());
}

export const onItemCopied = (handler: (text: string) => void) => on("item-copied", handler);
/** Fires when another program, such as an AI app, changes the filter. */
export const onRecipeChanged = (handler: (recipe: Recipe) => void) => on("recipe-changed", handler);

export function openLink(url: string): void {
  if (isDesktop) void openUrl(url);
  else window.open(url, "_blank", "noopener");
}

export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
