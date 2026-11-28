"use client";

import { useEffect, useState } from "react";
import { Footprints, Scale, Trash2 } from "lucide-react";
import { useFitness } from "@/components/fitness-provider";
import { useToast } from "@/components/toast-provider";
import { dateKey, formatDateKey, isValidDateKey } from "@/lib/fitness";
import type { DayMetrics } from "@/lib/types";

/** Number of recent days shown in the log and visual charts. */
const HISTORY_DAYS = 14;

export function MetricsPanel() {
  const { metrics, saveMetric, deleteMetric, restoreMetric, hydrated } = useFitness();
  const { showToast } = useToast();
  const [date, setDate] = useState("");
  const [weight, setWeight] = useState("");
  const [steps, setSteps] = useState("");
  const [status, setStatus] = useState("");

  function fillFrom(entry: DayMetrics | undefined) {
    setWeight(entry?.weightKg != null ? String(entry.weightKg) : "");
    setSteps(entry?.steps != null ? String(entry.steps) : "");
    setStatus("");
  }

  useEffect(() => {
    setDate((current) => current || dateKey());
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const entry = metrics.find((metric) => metric.date === date);
    setWeight(entry?.weightKg != null ? String(entry.weightKg) : "");
    setSteps(entry?.steps != null ? String(entry.steps) : "");
  }, [hydrated, date, metrics]);

  function pickDate(next: string) {
    setDate(next);
    setStatus("");
    fillFrom(metrics.find((metric) => metric.date === next));
  }

  function commitMetrics() {
    if (!isValidDateKey(date)) {
      setStatus("Pick a valid date.");
      return;
    }

    const weightValue = weight.trim() ? Number(weight.replace(",", ".")) : null;
    if (weightValue != null && (!Number.isFinite(weightValue) || weightValue <= 0)) {
      setStatus("Weight must be a positive number.");
      return;
    }

    const stepsValue = steps.trim() ? Number(steps) : null;
    if (stepsValue != null && (!Number.isInteger(stepsValue) || stepsValue < 0)) {
      setStatus("Steps must be a whole number.");
      return;
    }

    if (weightValue == null && stepsValue == null) {
      return;
    }

    const roundedWeight =
      weightValue == null ? null : Math.round(weightValue * 10) / 10;
    const existing = metrics.find((metric) => metric.date === date);
    if (
      existing &&
      existing.weightKg === roundedWeight &&
      existing.steps === stepsValue
    ) {
      return;
    }

    saveMetric({
      date,
      weightKg: roundedWeight,
      steps: stepsValue,
    });
    setStatus(`Auto-saved for ${formatDateKey(date)}.`);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!weight.trim() && !steps.trim()) {
      setStatus("Enter weight or steps.");
      return;
    }
    commitMetrics();
  }

  const history = metrics.slice(0, HISTORY_DAYS);
  const chronological = [...history].reverse();

  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-white">
            Weight &amp; steps
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            {hydrated
              ? `${metrics.length} day${metrics.length === 1 ? "" : "s"} logged`
              : "Loading…"}
          </p>
        </div>
      </div>

      {chronological.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <WeightTrendCard entries={chronological} />
          <StepsBarCard entries={chronological} />
        </div>
      ) : null}

      <form
        onSubmit={handleSubmit}
        className="space-y-3 rounded-2xl border border-white/[0.08] bg-panel/80 p-4 backdrop-blur-md sm:p-5"
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label htmlFor="metrics-date" className="text-xs font-medium text-muted">
              Date
            </label>
            <input
              id="metrics-date"
              type="date"
              required
              value={date}
              onChange={(event) => pickDate(event.target.value)}
              className={fieldClass}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="metrics-weight" className="text-xs font-medium text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Scale className="size-3.5 text-cyan-400" /> Weight (kg)
              </span>
            </label>
            <input
              id="metrics-weight"
              type="number"
              inputMode="decimal"
              step="0.1"
              min="0"
              value={weight}
              onChange={(event) => setWeight(event.target.value)}
              onBlur={commitMetrics}
              placeholder="72.4"
              className={fieldClass}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="metrics-steps" className="text-xs font-medium text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Footprints className="size-3.5 text-emerald-400" /> Steps
              </span>
            </label>
            <input
              id="metrics-steps"
              type="number"
              inputMode="numeric"
              step="1"
              min="0"
              value={steps}
              onChange={(event) => setSteps(event.target.value)}
              onBlur={commitMetrics}
              placeholder="8000"
              className={fieldClass}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            className="brand-gradient rounded-xl px-4 py-2 text-xs font-bold text-canvas transition-opacity hover:opacity-90"
          >
            Save entry
          </button>
          <span className="text-xs text-muted">
            {status || "Saves automatically when you finish typing"}
          </span>
        </div>
      </form>

      {history.length > 0 ? (
        <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-panel/80 backdrop-blur-md">
          <div className="hidden grid-cols-[1.3fr_1fr_1fr_auto] gap-2 border-b border-white/[0.06] px-4 py-2.5 text-[11px] uppercase tracking-wider text-muted sm:grid">
            <span>Day</span>
            <span>Weight</span>
            <span>Steps</span>
            <span className="sr-only">Actions</span>
          </div>
          <ul className="divide-y divide-white/[0.06]">
            {history.map((entry) => (
              <li
                key={entry.date}
                className="flex items-center justify-between gap-3 px-3.5 py-3 text-sm sm:grid sm:grid-cols-[1.3fr_1fr_1fr_auto] sm:items-center sm:px-4"
              >
                <div className="min-w-0 sm:contents">
                  <span className="block truncate font-medium text-slate-100 sm:font-normal">
                    {formatDateKey(entry.date)}
                  </span>
                  <div className="mt-0.5 flex items-center gap-3 text-xs sm:contents sm:text-sm">
                    <span className="tabular-nums text-teal-300">
                      {entry.weightKg != null ? `${entry.weightKg} kg` : "—"}
                    </span>
                    <span className="tabular-nums text-emerald-300">
                      {entry.steps != null ? `${entry.steps.toLocaleString()} steps` : "—"}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const snap = entry;
                    deleteMetric(entry.date);
                    if (entry.date === date) fillFrom(undefined);
                    showToast(`Deleted entry for ${formatDateKey(snap.date)}`, () =>
                      restoreMetric(snap),
                    );
                  }}
                  aria-label={`Delete entry for ${formatDateKey(entry.date)}`}
                  className="shrink-0 rounded-lg p-1.5 text-muted transition-colors hover:bg-rose-500/15 hover:text-rose-300"
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : hydrated ? (
        <p className="rounded-2xl border border-dashed border-white/15 bg-panel/40 px-4 py-8 text-center text-xs text-muted">
          Log your weight and steps to unlock visual trend charts.
        </p>
      ) : null}
    </section>
  );
}

function WeightTrendCard({ entries }: { entries: DayMetrics[] }) {
  const weights = entries.filter(
    (entry): entry is DayMetrics & { weightKg: number } => entry.weightKg != null,
  );
  const latest = weights[weights.length - 1];
  const first = weights[0];
  const delta =
    latest && first && weights.length > 1
      ? Math.round((latest.weightKg - first.weightKg) * 10) / 10
      : null;

  const min = weights.length ? Math.min(...weights.map((w) => w.weightKg)) : 0;
  const max = weights.length ? Math.max(...weights.map((w) => w.weightKg)) : 1;
  const span = max - min || 1;

  const points = weights
    .map((entry, idx) => {
      const x = weights.length === 1 ? 100 : (idx / (weights.length - 1)) * 200;
      const y = 46 - ((entry.weightKg - min) / span) * 36;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-gradient-to-br from-cyan-500/10 via-panel/80 to-panel p-4 backdrop-blur-md">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-medium text-cyan-200">
          <Scale className="size-3.5" /> Weight trend
        </span>
        {delta !== null ? (
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${
              delta <= 0
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-amber-500/15 text-amber-300"
            }`}
          >
            {delta > 0 ? `+${delta}` : delta} kg
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-xl font-bold tabular-nums text-white">
        {latest ? `${latest.weightKg} kg` : "—"}
      </p>
      {weights.length > 1 ? (
        <svg viewBox="0 0 200 54" className="mt-2 h-12 w-full overflow-visible">
          <polyline
            fill="none"
            stroke="#22d3ee"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={points}
          />
        </svg>
      ) : (
        <p className="mt-3 text-[11px] text-muted">
          Add one more day to draw the trend line.
        </p>
      )}
    </div>
  );
}

function StepsBarCard({ entries }: { entries: DayMetrics[] }) {
  const withSteps = entries.filter(
    (entry): entry is DayMetrics & { steps: number } => entry.steps != null,
  );
  const avg =
    withSteps.length > 0
      ? Math.round(
          withSteps.reduce((sum, entry) => sum + entry.steps, 0) / withSteps.length,
        )
      : null;
  const peak = withSteps.length
    ? Math.max(...withSteps.map((entry) => entry.steps), 10_000)
    : 10_000;

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-gradient-to-br from-emerald-500/10 via-panel/80 to-panel p-4 backdrop-blur-md">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-200">
          <Footprints className="size-3.5" /> Steps ({withSteps.length}d)
        </span>
        {avg !== null ? (
          <span className="text-[11px] text-muted">
            avg {avg.toLocaleString()}
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-xl font-bold tabular-nums text-white">
        {withSteps.length > 0
          ? withSteps[withSteps.length - 1].steps.toLocaleString()
          : "—"}
      </p>
      {withSteps.length > 0 ? (
        <div className="mt-2 flex h-12 items-end gap-1.5">
          {withSteps.map((entry) => {
            const h = Math.max(12, Math.round((entry.steps / peak) * 100));
            return (
              <div
                key={entry.date}
                title={`${formatDateKey(entry.date)}: ${entry.steps.toLocaleString()} steps`}
                className="flex-1 rounded-t-md bg-gradient-to-t from-emerald-500/50 to-cyan-400/90 transition-all"
                style={{ height: `${h}%` }}
              />
            );
          })}
        </div>
      ) : (
        <p className="mt-3 text-[11px] text-muted">No step bars yet.</p>
      )}
    </div>
  );
}

const fieldClass =
  "w-full rounded-xl border border-white/10 bg-canvas/70 px-3 py-2 text-sm text-white outline-none placeholder:text-muted/60 focus:border-indigo-400";
