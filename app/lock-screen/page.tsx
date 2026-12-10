import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LockScreenTester } from "@/components/lock-screen-tester";

export const metadata: Metadata = {
  title: "TrackLoop — Lock Screen Test",
  description: "Development-only lock-screen preview and time simulator.",
};

export default function LockScreenPage() {
  if (process.env.NODE_ENV !== "development") {
    notFound();
  }
  return <LockScreenTester />;
}
