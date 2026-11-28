"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Database,
  Dumbbell,
  LayoutList,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
} from "lucide-react";
import { useFitness } from "@/components/fitness-provider";
import { useReminders } from "@/components/reminder-provider";
import { useTasks, type TaskFilter } from "@/components/task-provider";
import { WEEKLY_WORKOUT_GOAL, weekRange } from "@/lib/fitness";
import { CATEGORIES, CATEGORY_DOT } from "@/lib/types";

/** Remembers the manual collapse choice across visits. */
const COLLAPSE_KEY = "daily.sidebar.collapsed";

export function Sidebar() {
  const { filter, setFilter, counts, tasks } = useTasks();
  const { workouts } = useFitness();
  const { reminders, permission } = useReminders();
  const pathname = usePathname();
  const router = useRouter();
  const onTasks = pathname === "/";
  const onFitness = pathname?.startsWith("/fitness") ?? false;
  const onReminders = pathname?.startsWith("/reminders") ?? false;
  const onAdmin = pathname?.startsWith("/admin") ?? false;

  const week = weekRange();
  const weekWorkouts = workouts.filter(
    (entry) => entry.date >= week.start && entry.date <= week.end,
  ).length;
  const activeReminders = reminders.filter((entry) => entry.enabled).length;

  function selectFilter(next: TaskFilter) {
    setFilter(next);
    if (!onTasks) router.push("/");
  }
  const open = counts.all;
  const done = tasks.filter((task) => task.done).length;

  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === "1");
  }, []);

  function toggleCollapsed() {
    setCollapsed((current) => {
      const next = !current;
      window.localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
      return next;
    });
  }

  const labelClass = `hidden flex-1 truncate text-left ${collapsed ? "" : "lg:inline"}`;
  const headingClass = `hidden px-3 pb-1 text-[10px] font-semibold uppercase tracking-widest text-muted/80 ${collapsed ? "" : "lg:block"}`;

  return (
    <aside
      className={`sticky top-0 flex h-dvh w-14 shrink-0 flex-col border-r border-white/[0.06] bg-panel/70 backdrop-blur-xl sm:w-16 ${
        collapsed ? "lg:w-14" : "lg:w-64"
      }`}
    >
      <div className="flex items-center gap-3 px-2 py-4 sm:px-3 sm:py-5 lg:px-5">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-400 via-accent to-cyan-400 text-canvas shadow-lg shadow-indigo-500/25">
          <Sparkles className="size-4.5" strokeWidth={2.5} />
        </span>
        <div className={`hidden min-w-0 ${collapsed ? "" : "lg:block"}`}>
          <p className="truncate text-sm font-bold tracking-tight text-white">Daily</p>
          <p className="truncate text-[11px] text-muted">Auto tracker</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-1.5 pb-4 sm:px-2 lg:px-3">
        <NavButton
          active={onTasks && filter === "all"}
          label="Today"
          count={counts.all}
          onClick={() => selectFilter("all")}
          icon={<LayoutList className="size-4 shrink-0" />}
          labelClass={labelClass}
          collapsed={collapsed}
        />

        <Link
          href="/fitness"
          title="Fitness — workouts, weight and steps"
          aria-current={onFitness ? "page" : undefined}
          className={`flex w-full items-center justify-center gap-3 rounded-xl px-2 py-2 text-sm transition-all sm:px-2.5 lg:px-3 ${
            collapsed ? "lg:justify-center" : "lg:justify-start"
          } ${
            onFitness
              ? "bg-gradient-to-r from-indigo-500/25 to-cyan-500/15 text-white ring-1 ring-indigo-400/30"
              : "text-muted hover:bg-white/[0.04] hover:text-slate-100"
          }`}
        >
          <span className="grid size-5 place-items-center">
            <Dumbbell className="size-4 shrink-0" />
          </span>
          <span className={labelClass}>Fitness</span>
          <span
            className={`hidden rounded-md px-1.5 py-0.5 text-[11px] tabular-nums ${
              collapsed ? "" : "lg:inline"
            } ${onFitness ? "bg-white/15 text-white" : "text-muted"}`}
          >
            {weekWorkouts}/{WEEKLY_WORKOUT_GOAL}
          </span>
        </Link>

        <Link
          href="/reminders"
          title="Reminders & inactivity nudges"
          aria-current={onReminders ? "page" : undefined}
          className={`flex w-full items-center justify-center gap-3 rounded-xl px-2 py-2 text-sm transition-all sm:px-2.5 lg:px-3 ${
            collapsed ? "lg:justify-center" : "lg:justify-start"
          } ${
            onReminders
              ? "bg-gradient-to-r from-amber-500/20 to-orange-500/10 text-white ring-1 ring-amber-400/30"
              : "text-muted hover:bg-white/[0.04] hover:text-slate-100"
          }`}
        >
          <span className="relative grid size-5 place-items-center">
            <Bell className="size-4 shrink-0" />
            {permission === "granted" ? (
              <span className="absolute right-0 top-0 size-1.5 rounded-full bg-emerald-400 ring-2 ring-panel" />
            ) : null}
          </span>
          <span className={labelClass}>Reminders</span>
          <span
            className={`hidden rounded-md px-1.5 py-0.5 text-[11px] tabular-nums ${
              collapsed ? "" : "lg:inline"
            } ${onReminders ? "bg-white/15 text-white" : "text-muted"}`}
          >
            {activeReminders}
          </span>
        </Link>

        <p className={`${headingClass} pt-5`}>Spaces</p>
        <div className="space-y-1 pt-3 lg:pt-0">
          {CATEGORIES.map((category) => (
            <NavButton
              key={category}
              active={onTasks && filter === category}
              label={category}
              count={counts[category]}
              onClick={() => selectFilter(category)}
              icon={
                <span
                  className={`size-2 shrink-0 rounded-full shadow-sm ${CATEGORY_DOT[category]}`}
                />
              }
              title={category}
              labelClass={labelClass}
              collapsed={collapsed}
            />
          ))}
        </div>

        <div className="mt-3 space-y-1 border-t border-white/[0.06] pt-2">
          <Link
            href="/admin"
            title="Admin — database records"
            aria-current={onAdmin ? "page" : undefined}
            className={`flex w-full items-center justify-center gap-3 rounded-xl px-2 py-2 text-sm transition-all sm:px-2.5 lg:px-3 ${
              collapsed ? "lg:justify-center" : "lg:justify-start"
            } ${
              onAdmin
                ? "bg-white/10 text-white ring-1 ring-white/15"
                : "text-muted hover:bg-white/[0.04] hover:text-slate-100"
            }`}
          >
            <span className="grid size-5 place-items-center">
              <Database className="size-4 shrink-0" />
            </span>
            <span className={labelClass}>Admin</span>
          </Link>

          <button
            type="button"
            onClick={toggleCollapsed}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            className={`hidden w-full items-center justify-center gap-3 rounded-xl px-2 py-2 text-sm text-muted transition-colors hover:bg-white/[0.04] hover:text-slate-100 sm:px-2.5 lg:flex lg:px-3 ${
              collapsed ? "lg:justify-center" : "lg:justify-start"
            }`}
          >
            <span className="grid size-5 place-items-center">
              {collapsed ? (
                <PanelLeftOpen className="size-4 shrink-0" />
              ) : (
                <PanelLeftClose className="size-4 shrink-0" />
              )}
            </span>
            <span className={labelClass}>
              {collapsed ? "Expand" : "Collapse"}
            </span>
          </button>
        </div>
      </nav>

      <div
        className={`border-t border-white/[0.06] px-2 py-3 text-xs text-muted sm:px-3 sm:py-4 ${
          collapsed ? "lg:px-2" : "lg:px-5"
        }`}
      >
        <div className={`hidden items-center justify-between ${collapsed ? "" : "lg:flex"}`}>
          <span>
            {open} open · {done} done
          </span>
          <span
            className={`inline-flex items-center gap-1 text-[11px] ${
              permission === "granted" ? "text-emerald-400" : "text-muted"
            }`}
          >
            <span
              className={`size-1.5 rounded-full ${
                permission === "granted" ? "bg-emerald-400" : "bg-slate-600"
              }`}
            />
            {permission === "granted" ? "Live" : "Local"}
          </span>
        </div>
        <p
          className={`truncate text-center ${collapsed ? "lg:block" : "lg:hidden"}`}
          title={`${open} open`}
        >
          {open}
        </p>
      </div>
    </aside>
  );
}

function NavButton({
  active,
  label,
  count,
  icon,
  onClick,
  title,
  labelClass,
  collapsed,
}: {
  active: boolean;
  label: string;
  count: number;
  icon: React.ReactNode;
  onClick: () => void;
  title?: string;
  labelClass: string;
  collapsed: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title ?? label}
      aria-current={active ? "page" : undefined}
      className={`flex w-full items-center justify-center gap-3 rounded-xl px-2 py-2 text-sm transition-all sm:px-2.5 lg:px-3 ${
        collapsed ? "lg:justify-center" : "lg:justify-start"
      } ${
        active
          ? "bg-gradient-to-r from-indigo-500/25 to-violet-500/15 text-white ring-1 ring-indigo-400/30"
          : "text-muted hover:bg-white/[0.04] hover:text-slate-100"
      }`}
    >
      <span className="grid size-5 place-items-center">{icon}</span>
      <span className={labelClass}>{label}</span>
      <span
        className={`hidden rounded-md px-1.5 py-0.5 text-[11px] tabular-nums ${
          collapsed ? "" : "lg:inline"
        } ${active ? "bg-white/15 text-white" : "text-muted"}`}
      >
        {count}
      </span>
    </button>
  );
}
