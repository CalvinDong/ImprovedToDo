interface Props {
  label: string;
  autoFocus?: boolean;
  /** openPanel is true for Shift + Enter */
  onAdd: (title: string, openPanel: boolean) => void;
  /** Called on Escape */
  onCancel?: () => void;
}

export default function AddTaskInput({ label, autoFocus, onAdd, onCancel }: Props) {
  return (
    <input
      type="text"
      className="input shadow-none p-0 leading-none border-none bg-transparent w-full
                 focus:outline-none focus:ring-0 focus:border-none focus:shadow-none"
      placeholder={label}
      aria-label={label}
      maxLength={100}
      autoFocus={autoFocus}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          onCancel?.();
          return;
        }

        if (e.key !== "Enter") return;
        const title = e.currentTarget.value.trim();
        if (!title) return;
        onAdd(title, e.shiftKey);
        e.currentTarget.value = "";
      }}
    />
  );
}
