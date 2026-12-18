const features = [
  {
    title: "Lists and folders",
    text: "Keep work, home and everything else in lists of their own, and gather lists into folders. Drag them into the order you like.",
  },
  {
    title: "Subtasks that add up",
    text: "Break a task into steps. Progress shows on the task, and you're warned if a subtask is due after the task it belongs to.",
  },
  {
    title: "Your order, or a sorted one",
    text: "Drag tasks into the order you'll do them, or sort them when you want a different view. Each section keeps its own.",
  },
  {
    title: "Settings that suit you",
    text: "Choose whether finished tasks stay in This week, whether finishing a task finishes its subtasks, and whether empty folders go away.",
  },
];

export default function Features() {
  return (
    <section aria-labelledby="features-heading" className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
      <div className="flex flex-col gap-10">
        <h2 id="features-heading" className="max-w-2xl text-balance text-3xl font-bold">
          Enough to stay organised, not enough to get in the way
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2">
          {features.map((feature) => (
            <li key={feature.title} className="rounded-box border border-base-300 bg-base-100 p-6">
              <h3 className="text-lg font-semibold">{feature.title}</h3>
              <p className="mt-2 text-base-content/80">{feature.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
