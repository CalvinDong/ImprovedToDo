import { Link } from "react-router-dom";
import { logInPath, signUpUrl } from "./links";
import WeekMark from "./WeekMark";

export default function LandingHeader() {
  return (
    <header className="border-b border-base-300">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5 font-semibold" aria-label="theweek.today, home">
          <WeekMark className="h-4 w-auto" />
          <span>theweek.today</span>
        </Link>
        <nav aria-label="Account" className="flex items-center gap-2">
          <Link to={logInPath} className="btn btn-ghost btn-sm sm:btn-md">
            Log in
          </Link>
          <a href={signUpUrl} className="btn btn-primary btn-sm sm:btn-md">
            Create account
          </a>
        </nav>
      </div>
    </header>
  );
}
