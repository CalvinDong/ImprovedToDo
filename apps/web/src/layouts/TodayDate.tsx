import { useToday } from "../features/tasks/hooks/useToday";
import { fromDateKey } from "../features/tasks/model/taskPlan";

/**
 * Today's weekday and full date, for the top of the navigation panel. It is the
 * date the rest of the app goes by, in the user's own time zone, so it can't
 * disagree with a task that is "Due today", and it changes at midnight with
 * the app open.
 */
export default function TodayDate() {
  const today = useToday();
  const date = fromDateKey(today);

  return (
    <time dateTime={today} className="mb-4 flex flex-col px-3 leading-tight">
      <span className="text-lg font-semibold">
        {date.toLocaleDateString("en-AU", { weekday: "long" })}
      </span>
      <span className="text-sm text-base-content/60">
        {date.toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" })}
      </span>
    </time>
  );
}
