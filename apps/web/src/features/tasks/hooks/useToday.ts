import { useEffect, useState } from "react";
import { toDateKey } from "../model/taskPlan";

/** Today's local date, kept current when the app is left open past midnight. */
export function useToday(): string {
  const [today, setToday] = useState(() => toDateKey(new Date()));

  useEffect(() => {
    const update = () => setToday(toDateKey(new Date()));
    const interval = setInterval(update, 30_000);
    document.addEventListener("visibilitychange", update);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  return today;
}
