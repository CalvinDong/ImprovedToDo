import ClosingCall from "../features/landing/ClosingCall";
import Features from "../features/landing/Features";
import Hero from "../features/landing/Hero";
import HowItWorks from "../features/landing/HowItWorks";
import LandingFooter from "../features/landing/LandingFooter";
import LandingHeader from "../features/landing/LandingHeader";

/** What a visitor who isn't signed in sees at the front door: what the app is, and the way in. */
export default function WelcomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-base-100 text-base-content">
      <LandingHeader />
      <main className="flex-1">
        <Hero />
        <HowItWorks />
        <Features />
        <ClosingCall />
      </main>
      <LandingFooter />
    </div>
  );
}
