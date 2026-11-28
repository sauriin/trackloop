import type { Metadata, Viewport } from "next";
import "./globals.css";
import { FitnessProvider } from "@/components/fitness-provider";
import { ReminderBanner } from "@/components/reminder-banner";
import { ReminderProvider } from "@/components/reminder-provider";
import { TaskProvider } from "@/components/task-provider";
import { ToastProvider } from "@/components/toast-provider";
import { TopBar } from "@/components/top-bar";

export const metadata: Metadata = {
  title: "Daily — unified smart tracker",
  description:
    "Type anything to track tasks, workouts, weight, steps and auto-reminders in one cockpit.",
};

export const viewport: Viewport = {
  themeColor: "#07090f",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans">
        <ToastProvider>
          <TaskProvider>
            <FitnessProvider>
              <ReminderProvider>
                <div className="flex min-h-dvh flex-col">
                  <TopBar />
                  <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
                    <ReminderBanner />
                    {children}
                  </main>
                </div>
              </ReminderProvider>
            </FitnessProvider>
          </TaskProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
