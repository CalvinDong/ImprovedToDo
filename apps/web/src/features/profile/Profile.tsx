import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { envConfig } from "../../shared/envValues";
import { DISPLAY_NAME_MAX_LENGTH, profileQueryOptions } from "./profileApi";
import { useUpdateProfileMutation } from "./useUpdateProfileMutation";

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
  const { data: profile, isPending, isLoadingError } = useQuery(profileQueryOptions);

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-4xl font-bold">Profile</h1>

      {isPending ? (
        <div>Loading your profile...</div>
      ) : isLoadingError || !profile ? (
        <div role="alert">Your profile could not be loaded.</div>
      ) : (
        <>
          <section className="flex flex-col gap-3" aria-label="Account">
            <h2 className="text-2xl font-bold">Account</h2>
            <div className="card bg-base-200 shadow-sm">
              <dl className="divide-y divide-base-300">
                <NameRow name={profile.displayName} />
                {[
                  ["Email", profile.email],
                  [
                    "Member since",
                    profile.createdAtUtc ? formatJoined(profile.createdAtUtc) : "Not recorded",
                  ],
                ].map(([term, value]) => (
                  <div key={term} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 p-4">
                    <dt className="font-semibold">{term}</dt>
                    <dd className="min-w-0 wrap-break-word text-base-content/70">
                      <span>{value}</span>
                    </dd>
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
                  <span className="font-semibold">Change password</span>
                  <span id={passwordNoteId} className="block text-sm text-base-content/60">
                    You&apos;ll enter your current password on the next page, then be signed out of every
                    device and sign in again with the new one.
                  </span>
                </span>
                {/* A page of the API, which is where passwords are typed. This app never sees one. */}
                <a
                  href={`${envConfig.AUTH_SERVER}/change-password`}
                  className="btn btn-sm shrink-0"
                  aria-describedby={passwordNoteId}
                >
                  Change password
                </a>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

/** The user's name, which they can change. */
function NameRow({ name }: { name: string }) {
  const updateProfileMutation = useUpdateProfileMutation();
  const [draft, setDraft] = useState<string | null>(null);
  const isEditing = draft !== null;
  const canSave = !!draft?.trim();

  function save() {
    if (!canSave) return;
    const displayName = draft!.trim();
    setDraft(null);
    if (displayName !== name) updateProfileMutation.mutate({ displayName });
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 p-4">
      <dt className="font-semibold">Name</dt>
      <dd className="flex min-w-0 flex-wrap items-center justify-end gap-2 text-base-content/70">
        {isEditing ? (
          <form
            className="flex flex-wrap items-center justify-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <input
              type="text"
              className="input input-sm w-56 max-w-full"
              aria-label="Display name"
              maxLength={DISPLAY_NAME_MAX_LENGTH}
              value={draft}
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setDraft(null);
              }}
            />
            <button type="submit" className="btn btn-sm btn-primary" disabled={!canSave}>
              Save
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setDraft(null)}>
              Cancel
            </button>
          </form>
        ) : (
          <>
            {/* Accounts can be made without a name. */}
            <span className="min-w-0 wrap-break-word">{name.trim() || "Not set"}</span>
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              aria-label="Edit name"
              onClick={() => {
                updateProfileMutation.reset();
                setDraft(name);
              }}
            >
              Edit
            </button>
          </>
        )}
        {updateProfileMutation.isError && (
          <p role="alert" className="basis-full text-right text-sm text-error">
            Your name could not be saved. Your previous name has been restored.
          </p>
        )}
      </dd>
    </div>
  );
}
