const steps = [
  {
    title: "Plan the week",
    text: "Add tasks as they come up and set them for this week. Give them a due date if they have one.",
  },
  {
    title: "Pick today",
    text: "Each morning, move the tasks you'll do today into Today. The rest wait in This week.",
  },
  {
    title: "Tick it off",
    text: "Check off tasks and their subtasks as you go. Progress shows on the task, so a long one never looks untouched.",
  },
];

export default function HowItWorks() {
  return (
    <section aria-labelledby="how-heading" className="bg-base-200">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-16 sm:px-6">
        <h2 id="how-heading" className="max-w-2xl text-balance text-3xl font-bold">
          A week at a time, a day at a time
        </h2>
        <ol className="grid gap-8 md:grid-cols-3">
          {steps.map((step, index) => (
            <li key={step.title} className="flex flex-col gap-3">
              <span
                aria-hidden="true"
                className="grid size-9 place-items-center rounded-full bg-primary font-bold text-primary-content"
              >
                {index + 1}
              </span>
              <h3 className="text-xl font-semibold">{step.title}</h3>
              <p className="text-base-content/80">{step.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
