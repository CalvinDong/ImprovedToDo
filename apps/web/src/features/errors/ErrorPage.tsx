import type { ReactNode } from "react";

interface Props {
  /** A short code shown above the title, such as "404" */
  code?: string;
  title: string;
  message: ReactNode;
  /** Buttons or links for where to go next */
  actions: ReactNode;
  /** Technical details, folded away; only for development builds */
  details?: string;
}

/** A page for when something can't be shown, laid out like the app's other pages. */
export default function ErrorPage({ code, title, message, actions, details }: Props) {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1">
        {code && (
          <p className="text-sm font-semibold tracking-wide text-base-content/50">{code}</p>
        )}
        <h1 className="text-4xl font-bold">{title}</h1>
      </div>

      <div className="card bg-base-200 shadow-sm">
        <div className="flex flex-col gap-4 p-4">
          <p className="text-base-content/70">{message}</p>
          <div className="flex flex-wrap gap-2">{actions}</div>
          {details && (
            <details className="text-sm">
              <summary className="cursor-pointer text-base-content/60">Details</summary>
              <pre className="mt-2 overflow-x-auto rounded-box bg-base-300 p-3 text-xs whitespace-pre-wrap">
                {details}
              </pre>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}
