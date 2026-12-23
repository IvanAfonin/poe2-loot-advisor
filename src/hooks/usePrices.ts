import { useCallback, useEffect, useMemo, useState } from "react";
import { errorText, fetchLeagues, fetchPrices, isDesktop } from "@/lib/backend";
import { type League, PriceBook, type Prices } from "@/lib/prices";

const MINUTE = 60 * 1000;
/** poe.ninja's PoE2 prices change about once an hour, so asking more often brings nothing new. */
const FRESH = 60 * MINUTE;
const RETRY = 10 * MINUTE;

/** Loads prices for the league, and again as soon as they are an hour old. */
export function usePrices(league: string) {
  const [prices, setPrices] = useState<Prices | null>(null);
  const [leagues, setLeagues] = useState<League[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // The league picker still offers the current league when this fails.
    if (isDesktop) fetchLeagues().then(setLeagues, () => {});
  }, []);

  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt((count) => count + 1), []);

  useEffect(() => {
    if (!isDesktop) return;
    let current = true;
    setLoading(true);
    setError(null);
    setPrices((old) => (old?.league === league ? old : null));
    fetchPrices(league)
      .then(
        (result) => current && setPrices(result),
        (reason) => current && setError(errorText(reason)),
      )
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [league, attempt]);

  useEffect(() => {
    if (loading) return;
    // Prices that are still old after loading mean that poe.ninja didn't answer.
    const left = prices ? prices.fetchedAt * 1000 + FRESH - Date.now() : 0;
    const timer = setTimeout(refresh, left > 0 ? left + 5000 : RETRY);
    return () => clearTimeout(timer);
  }, [loading, prices, attempt, refresh]);

  const book = useMemo(() => prices && new PriceBook(prices), [prices]);
  return { book, leagues, loading, error, refresh };
}
