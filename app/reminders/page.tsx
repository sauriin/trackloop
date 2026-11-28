import type { Metadata } from "next";
import { RemindersView } from "@/components/reminders-view";

export const metadata: Metadata = {
  title: "Reminders — Daily",
  description: "Auto-sensed reminders and inactivity update notifications.",
};

export default function RemindersPage() {
  return <RemindersView />;
}
