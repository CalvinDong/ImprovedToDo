import { Link } from "react-router-dom";
import { logInPath, signUpUrl } from "./links";
import WeekPreview from "./WeekPreview";

export default function Hero() {
  return (
    <section aria-labelledby="hero-heading" className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
      <div className="grid items-center gap-12 lg:grid-cols-[1.1fr_1fr]">
        <div className="flex flex-col gap-6">
          <h1 id="hero-heading" className="text-balance font-bold">
            Plan the week. Pick today.
          </h1>
          <p className="max-w-xl text-lg text-base-content/80">
            theweek.today keeps the whole week's tasks in one place, and lets you choose each morning which of them are
            for today. You don't have to schedule every hour to get the right things done.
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
        <div className="flex justify-center lg:justify-end">
          <WeekPreview />
        </div>
      </div>
    </section>
  );
}
