import { Link } from "react-router-dom";
import { logInPath, signUpUrl } from "./links";
import WeekMark from "./WeekMark";

export default function LandingFooter() {
  return (
    <footer className="border-t border-base-300">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 sm:px-6">
        <span className="flex items-center gap-2.5 font-semibold">
          <WeekMark className="h-3.5 w-auto" />
          theweek.today
        </span>
        <nav aria-label="Account links" className="flex items-center gap-5 text-sm">
          <Link to={logInPath} className="link link-hover">
            Log in
          </Link>
          <a href={signUpUrl} className="link link-hover">
            Create account
          </a>
        </nav>
      </div>
    </footer>
  );
}
