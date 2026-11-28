import type { Metadata } from "next";
import { FitnessView } from "@/components/fitness-view";

export const metadata: Metadata = {
  title: "Fitness — Daily",
  description: "Workouts, exercise checklists, weight and steps.",
};

export default function FitnessPage() {
  return <FitnessView />;
}
