import { DueDateText } from "../tasks/components/DueDateLabel";
import Checkbox from "../tasks/components/TaskCheckbox";
import TaskCard from "../tasks/components/TaskList/TaskCard";
import TaskProgress from "../tasks/components/TaskProgress";
import type { SubtaskViewModel } from "../tasks/model/taskTypes";
import { addDays, daysBetween, fromDateKey, getWeekStart, toDateKey } from "../tasks/model/taskPlan";

// An example of The Week page, put together from the app's own task card,
// checkbox, due date and progress, so that it looks as the app does. Dates are
// worked out from today, the way the app works them out. It is for looking at
// only: the whole of it is inert, so nothing in it can be focused or pressed, and
// screen readers get a description of it as one image.

function formatDate(key: string, options: Intl.DateTimeFormatOptions) {
  return fromDateKey(key).toLocaleDateString("en-AU", options);
}

const dayAndMonth = { day: "numeric", month: "short" } as const;

type ExampleTask = {
  title: string;
  dueDate: string;
  completed?: boolean;
  /** How many of three subtasks are done */
  subtasksDone?: number;
};

function subtasksFor(done: number): Pick<{ subtasks: SubtaskViewModel[] }, "subtasks"> {
  return {
    subtasks: [0, 1, 2].map((index) => ({ completed: index < done }) as SubtaskViewModel),
  };
}

function Card({
  task,
  today,
  isInThisWeek = false,
}: {
  task: ExampleTask;
  today: string;
  isInThisWeek?: boolean;
}) {
  const completed = task.completed ?? false;
  // As in the app, a task in This week that is due can be moved into Today.
  const isDue = !completed && task.dueDate <= today;

  return (
    <TaskCard completed={completed}>
      <div className="flex w-full min-w-0 items-center gap-3">
        <span className="shrink-0 cursor-grab">⋮⋮</span>
        <Checkbox checked={completed} onChange={() => {}} label={task.title} />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
          <div className="min-w-0 grow basis-32">
            <p
              className={`card-title leading-tight ${completed ? "text-base-content/50 line-through" : ""}`}
            >
              {task.title}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <DueDateText
                dueDate={task.dueDate}
                today={today}
                completed={completed}
                highlightDueToday={isInThisWeek}
              />
              {task.subtasksDone !== undefined && <TaskProgress task={subtasksFor(task.subtasksDone)} />}
            </div>
          </div>
          {isInThisWeek && isDue && <span className="btn btn-sm shrink-0">Add to Today</span>}
        </div>
      </div>
    </TaskCard>
  );
}

function SortButton() {
  return (
    <span className="btn btn-sm border-base-300 bg-base-100 font-medium">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        fill="none"
        viewBox="0 0 24 24"
        strokeWidth={2}
        stroke="currentColor"
        className="size-4"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M3 7.5 7.5 3m0 0L12 7.5M7.5 3v13.5m13.5 0L16.5 21m0 0L12 16.5m4.5 4.5V7.5"
        />
      </svg>
      Sort
    </span>
  );
}

function Section({
  title,
  subtitle,
  progress,
  addLabel,
  children,
}: {
  title: string;
  subtitle: string;
  progress?: string;
  addLabel: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <p className="text-xl font-bold">{title}</p>
          <span className="text-sm text-base-content/60">{subtitle}</span>
        </div>
        <div className="flex items-center gap-3 text-sm">
          {progress && <span className="text-base-content/60">{progress}</span>}
          <SortButton />
        </div>
      </div>
      {children}
      <TaskCard>
        <span className="text-sm text-base-content/60">+ {addLabel}</span>
      </TaskCard>
    </div>
  );
}

export default function WeekPreview() {
  const today = toDateKey(new Date());
  const weekStart = getWeekStart(today);
  // The tasks of This week are all due by its Sunday, so the examples stay within it.
  const daysLeft = daysBetween(today, addDays(weekStart, 6));
  const inDays = (days: number) => addDays(today, Math.min(days, daysLeft));

  const todays: ExampleTask[] = [
    { title: "Send the invoice to Dana", dueDate: today, completed: true },
    { title: "Plan Friday's talk", dueDate: today, subtasksDone: 1 },
    { title: "Book the dentist", dueDate: today },
  ];
  const thisWeek: ExampleTask[] = [
    { title: "Call the plumber", dueDate: today },
    { title: "Buy groceries", dueDate: inDays(2) },
    { title: "Renew the passport", dueDate: inDays(4) },
  ];

  return (
    <div
      role="img"
      aria-label="An example of The Week page. Today has three tasks, one of them done. This week has three more, each showing when it is due, and one that is due now can be moved into Today."
      className="w-full max-w-md select-none rounded-box border border-base-300 bg-base-300 p-5 shadow-xl"
    >
      <div inert className="flex flex-col gap-6">
        <Section
          title="Today"
          subtitle={formatDate(today, { weekday: "long", ...dayAndMonth })}
          progress={`${todays.filter((task) => task.completed).length} of ${todays.length} done`}
          addLabel="Add a task for today"
        >
          {todays.map((task) => (
            <Card key={task.title} task={task} today={today} />
          ))}
        </Section>

        <Section
          title="This week"
          subtitle={`${formatDate(weekStart, dayAndMonth)} – ${formatDate(addDays(weekStart, 6), dayAndMonth)}`}
          progress={`0 of ${thisWeek.length} done`}
          addLabel="Add a task for this week"
        >
          {thisWeek.map((task) => (
            <Card key={task.title} task={task} today={today} isInThisWeek />
          ))}
        </Section>
      </div>
    </div>
  );
}
