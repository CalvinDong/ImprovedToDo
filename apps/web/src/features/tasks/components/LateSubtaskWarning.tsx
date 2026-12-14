interface Props {
  /** What the warning says, read by screen readers and shown on hover */
  label: string;
}

/** A small red exclamation mark, for subtasks due after their task. */
export default function LateSubtaskWarning({ label }: Props) {
  return (
    <span role="img" aria-label={label} title={label} className="inline-flex shrink-0 text-error">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 20 20"
        fill="currentColor"
        className="size-4"
        aria-hidden="true"
      >
        <path
          fillRule="evenodd"
          d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-8-5a.75.75 0 0 1 .75.75v4.5a.75.75 0 0 1-1.5 0v-4.5A.75.75 0 0 1 10 5Zm0 10a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
          clipRule="evenodd"
        />
      </svg>
    </span>
  );
}

