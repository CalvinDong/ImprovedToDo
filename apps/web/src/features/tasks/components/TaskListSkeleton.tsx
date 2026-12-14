interface Props {
    /** The page's title, shown straight away so the page doesn't jump. */
    title: string;
}

const PLACEHOLDER_COUNT = 4;

/** Faded cards in the shape of a task list, shown while the tasks load. */
export default function TaskListSkeleton({ title }: Props) {
    return (
        <div className="flex flex-col gap-3">
            <h1 className="text-4xl font-bold">{title}</h1>
            <div role="status" aria-label="Loading tasks" className="flex flex-col gap-3">
                {Array.from({ length: PLACEHOLDER_COUNT }, (_, i) => (
                    <div
                        key={i}
                        aria-hidden="true"
                        className="skeleton h-16 w-full rounded-box bg-base-200"
                        // Each fainter than the last, trailing off down the page.
                        style={{ opacity: 1 - i * 0.2 }}
                    />
                ))}
            </div>
        </div>
    );
}
