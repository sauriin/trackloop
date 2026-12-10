import { TaskTracker } from "@/components/task-tracker";

export default function Page() {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-xl px-4 py-8 sm:px-6 sm:py-12">
      <TaskTracker />
    </main>
  );
}
