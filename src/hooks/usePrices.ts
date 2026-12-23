import { useCallback, useEffect, useMemo, useState } from "react";
import { errorText, fetchLeagues, fetchPrices, isDesktop } from "@/lib/backend";
import { type League, PriceBook, type Prices } from "@/lib/prices";

const HOUR = 60 * 60 * 1000;

/** Loads prices for the league and refreshes them every hour while the app is open. */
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
    const timer = setInterval(refresh, HOUR);
    return () => clearInterval(timer);
  }, [refresh]);

  const book = useMemo(() => prices && new PriceBook(prices), [prices]);
  return { book, leagues, loading, error, refresh };
}
