import { useId } from "react";
import { useQuery } from "@tanstack/react-query";
import { settingsQueryOptions } from "./settingsApi";
import { useUpdateSettingsMutation } from "./useUpdateSettingsMutation";

export default function Settings() {
  const descriptionId = useId();
  const subtasksDescriptionId = useId();
  const { data: settings, isPending } = useQuery(settingsQueryOptions);
  const updateSettingsMutation = useUpdateSettingsMutation();

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-4xl font-bold">Settings</h1>

      {updateSettingsMutation.isError && (
        <div role="alert" className="alert alert-error">
          <span>The setting could not be saved. Please try again.</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => updateSettingsMutation.reset()}
          >
            Dismiss
          </button>
        </div>
      )}

      {isPending ? (
        <div>Loading settings...</div>
      ) : !settings ? (
        <div>Failed to load settings.</div>
      ) : (
        <section className="flex flex-col gap-3" aria-label="The Week">
          <h2 className="text-2xl font-bold">The Week</h2>
          <div className="card bg-base-200 shadow-sm">
            <label className="flex cursor-pointer items-center justify-between gap-6 p-4">
              <span>
                <span className="block font-semibold">
                  Keep finished tasks in This week
                </span>
                <span id={descriptionId} className="block text-sm text-base-content/60">
                  When this is off, a task you planned for a day leaves The Week once
                  it&apos;s finished and the day is over. You can still find it in All
                  Tasks.
                </span>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="toggle toggle-primary shrink-0"
                aria-label="Keep finished tasks in This week"
                aria-describedby={descriptionId}
                checked={settings.keepFinishedTasksInWeek}
                onChange={(e) =>
                  updateSettingsMutation.mutate({
                    keepFinishedTasksInWeek: e.target.checked,
                  })
                }
              />
            </label>
          </div>
        </section>
      )}

      {settings && (
        <section className="flex flex-col gap-3" aria-label="Subtasks">
          <h2 className="text-2xl font-bold">Subtasks</h2>
          <div className="card bg-base-200 shadow-sm">
            <label className="flex cursor-pointer items-center justify-between gap-6 p-4">
              <span>
                <span className="block font-semibold">
                  Complete subtasks with their task
                </span>
                <span
                  id={subtasksDescriptionId}
                  className="block text-sm text-base-content/60"
                >
                  When this is on, completing a task also ticks off any of its
                  subtasks that aren&apos;t done. Reopening the task leaves its subtasks
                  as they are.
                </span>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="toggle toggle-primary shrink-0"
                aria-label="Complete subtasks with their task"
                aria-describedby={subtasksDescriptionId}
                checked={settings.completeSubtasksWithTask}
                onChange={(e) =>
                  updateSettingsMutation.mutate({
                    completeSubtasksWithTask: e.target.checked,
                  })
                }
              />
            </label>
          </div>
        </section>
      )}
    </div>
  );
}
