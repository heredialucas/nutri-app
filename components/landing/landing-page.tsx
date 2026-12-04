"use client";

import { LandingHeader } from "./landing-header";
import { LandingHero } from "./landing-hero";
import { CalorieCalculator } from "./calorie-calculator";
import { LandingServices } from "./landing-services";
import { LandingApproach } from "./landing-approach";
import { LandingFeatures } from "./landing-features";
import { LandingWall } from "./landing-wall";
import { LandingBookingCta } from "./landing-booking-cta";
import { LandingPricing } from "./landing-pricing";
import { LandingContact } from "./landing-contact";
import { LandingFooter } from "./landing-footer";
import { LandingLoadingIntro } from "./landing-loading-intro";
import { SmoothScrollProvider } from "./smooth-scroll-provider";

export function LandingPage() {
  return (
    <SmoothScrollProvider>
      <LandingLoadingIntro />
      <div className="min-h-screen">
        <LandingHeader />
        <main>
          <LandingHero />
          <CalorieCalculator />
          <LandingServices />
          <LandingApproach />
          <LandingFeatures />
          <LandingWall />
          <LandingPricing />
          <LandingBookingCta />
          <LandingContact />
        </main>
        <LandingFooter />
      </div>
    </SmoothScrollProvider>
  );
}
