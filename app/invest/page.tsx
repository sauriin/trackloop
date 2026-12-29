import type { Metadata } from "next";
import { InvestTracker } from "@/components/invest-tracker";

export const metadata: Metadata = {
  title: "TrackLoop — Investments",
  description: "Monthly SIP and recurring investment reminders synced with Tasks and Lock Screen.",
};

export default function InvestPage() {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-xl px-4 py-8 sm:px-6 sm:py-12">
      <InvestTracker />
    </main>
  );
}
