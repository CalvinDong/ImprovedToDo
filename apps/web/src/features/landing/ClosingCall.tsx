import { Link } from "react-router-dom";
import { logInPath, signUpUrl } from "./links";

export default function ClosingCall() {
  return (
    <section aria-labelledby="closing-heading" className="bg-base-200">
      <div className="mx-auto flex w-full max-w-6xl flex-col items-start gap-6 px-4 py-16 sm:px-6">
        <h2 id="closing-heading" className="max-w-2xl text-balance text-3xl font-bold">
          Start with this week
        </h2>
        <p className="max-w-xl text-lg text-base-content/80">
          Make an account, add what's on your plate, and choose what's for today.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <a href={signUpUrl} className="btn btn-primary btn-lg">
            Create account
          </a>
          <Link to={logInPath} className="btn btn-outline btn-lg">
            Log in
          </Link>
        </div>
      </div>
    </section>
  );
}
