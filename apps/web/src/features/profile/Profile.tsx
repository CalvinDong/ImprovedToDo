import { useId } from "react";
import { useQuery } from "@tanstack/react-query";
import { profileQueryOptions } from "./profileApi";

/** A date like "16 December 2026", in the user's own time zone. */
function formatJoined(createdAtUtc: string) {
  return new Date(createdAtUtc).toLocaleDateString("en-AU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/** The user's own account: who they are, when they joined, and their password. */
export default function Profile() {
  const passwordNoteId = useId();
  const { data: profile, isPending, isError } = useQuery(profileQueryOptions);

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-4xl font-bold">Profile</h1>

      {isPending ? (
        <div>Loading your profile...</div>
      ) : isError || !profile ? (
        <div role="alert">Your profile could not be loaded.</div>
      ) : (
        <>
          <section className="flex flex-col gap-3" aria-label="Account">
            <h2 className="text-2xl font-bold">Account</h2>
            <div className="card bg-base-200 shadow-sm">
              <dl className="divide-y divide-base-300">
                {[
                  // Accounts can be made without a name.
                  ["Name", profile.displayName.trim() || "Not set"],
                  ["Email", profile.email],
                  [
                    "Member since",
                    profile.createdAtUtc ? formatJoined(profile.createdAtUtc) : "Not recorded",
                  ],
                ].map(([term, value]) => (
                  <div key={term} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 p-4">
                    <dt className="font-semibold">{term}</dt>
                    <dd className="min-w-0 wrap-break-word text-base-content/70">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          <section className="flex flex-col gap-3" aria-label="Password">
            <h2 className="text-2xl font-bold">Password</h2>
            <div className="card bg-base-200 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4">
                <span>
                  <span className="flex items-center gap-2 font-semibold">
                    Change password
                    <span className="badge badge-sm badge-ghost">Coming soon</span>
                  </span>
                  <span id={passwordNoteId} className="block text-sm text-base-content/60">
                    You&apos;ll be able to change your password here soon.
                  </span>
                </span>
                {/* Not working yet, so it can't be used. */}
                <button
                  type="button"
                  className="btn btn-sm shrink-0"
                  disabled
                  aria-describedby={passwordNoteId}
                >
                  Change password
                </button>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
