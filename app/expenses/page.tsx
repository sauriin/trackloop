import type { Metadata } from "next";
import { ExpenseTracker } from "@/components/expense-tracker";

export const metadata: Metadata = {
  title: "TrackLoop — Expenses",
  description: "Minimal expense & monthly budget tracker with HDFC/GPay SMS auto-ingest.",
};

export default function ExpensesPage() {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-xl px-4 py-8 sm:px-6 sm:py-12">
      <ExpenseTracker />
    </main>
  );
}
