import type { TaskPlan } from "../model/taskTypes";

interface Props {
  plan: TaskPlan;
  disabled?: boolean;
  onChange: (plan: TaskPlan) => void;
}

// Heroicons outline paths: sun, calendar-days and no-symbol
const options: { value: TaskPlan; label: string; iconPath: string }[] = [
  {
    value: "today",
    label: "Today",
    iconPath:
      "M12 3v2.25m6.364.386-1.591 1.591M21 12h-2.25m-.386 6.364-1.591-1.591M12 18.75V21m-4.773-4.227-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0Z",
  },
  {
    value: "week",
    label: "This week",
    iconPath:
      "M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5m-9-6h.008v.008H12v-.008ZM12 15h.008v.008H12V15Zm0 2.25h.008v.008H12v-.008ZM9.75 15h.008v.008H9.75V15Zm0 2.25h.008v.008H9.75v-.008ZM7.5 15h.008v.008H7.5V15Zm0 2.25h.008v.008H7.5v-.008Zm6.75-4.5h.008v.008h-.008v-.008Zm0 2.25h.008v.008h-.008V15Zm0 2.25h.008v.008h-.008v-.008Zm2.25-4.5h.008v.008H16.5v-.008Zm0 2.25h.008v.008H16.5V15Z",
  },
  {
    value: "none",
    label: "Not planned",
    iconPath:
      "M18.364 18.364A9 9 0 0 0 5.636 5.636m12.728 12.728A9 9 0 0 1 5.636 5.636m12.728 12.728L5.636 5.636",
  },
];

// The icons sit in the task panel's column of checkboxes and icons, and the
// labels in its column of text. The highlight reaches into the panel's margin.
export default function TaskPlanControl({ plan, disabled, onChange }: Props) {
  return (
    <div className="flex flex-col gap-1" role="group" aria-label="Plan task for">
      {options.map(({ value, label, iconPath }) => (
        <button
          key={value}
          type="button"
          className={`-mx-3 flex items-center gap-4 rounded-md px-3 py-2 text-left text-sm transition-colors
                      enabled:cursor-pointer disabled:opacity-50
                      focus-visible:outline-2 focus-visible:outline-primary ${
                        plan === value
                          ? "bg-primary/10 font-semibold text-primary"
                          : "enabled:hover:bg-base-300"
                      }`}
          aria-pressed={plan === value}
          disabled={disabled}
          onClick={() => {
            if (value !== plan) onChange(value);
          }}
        >
          <span className="flex w-6 shrink-0 justify-center">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={1.5}
              stroke="currentColor"
              className="size-5"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d={iconPath} />
            </svg>
          </span>
          {label}
        </button>
      ))}
    </div>
  );
}
