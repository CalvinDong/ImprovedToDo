/** Seven days, with one filled in: today. Decoration, so hidden from screen readers. */
export default function WeekMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 12" className={className} aria-hidden="true">
      {[0, 1, 2, 3, 4, 5, 6].map((day) => (
        <rect
          key={day}
          x={day * 4}
          y={day === 3 ? 0 : 3}
          width="3"
          height={day === 3 ? 12 : 6}
          rx="1.5"
          className={day === 3 ? "fill-primary" : "fill-base-content/30"}
        />
      ))}
    </svg>
  );
}
