import type { Metadata } from "next";
import { ExpensesView } from "@/components/expenses-view";

export const metadata: Metadata = {
  title: "Expenses — Daily",
  description: "Auto-captured HDFC Bank, Google Pay & INR expenses.",
};

export default function ExpensesPage() {
  return <ExpensesView />;
}
