"use client";

import { memo, useState } from "react";
import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { formatDateKey } from "@/lib/fitness";
import type { Workout } from "@/lib/types";

export const WorkoutItem = memo(function WorkoutItem({
  workout,
  onToggleExercise,
  onPatch,
  onEdit,
  onDelete,
}: {
  workout: Workout;
  onToggleExercise: (workoutId: string, exerciseId: string) => void;
  onPatch: (
    id: string,
    patch: { title?: string; notes?: string; addExercise?: string },
  ) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string, title: string) => void;
}) {
  const done = workout.exercises.filter((exercise) => exercise.done).length;
  const pct =
    workout.exercises.length > 0
      ? Math.round((done / workout.exercises.length) * 100)
      : 0;

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(workout.title);
  const [newExercise, setNewExercise] = useState("");
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState(workout.notes);

  function commitTitle() {
    setEditingTitle(false);
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setTitleDraft(workout.title);
      return;
    }
    if (trimmed !== workout.title) {
      onPatch(workout.id, { title: trimmed });
    }
  }

  function commitNotes() {
    setEditingNotes(false);
    const trimmed = notesDraft.trim();
    if (trimmed !== workout.notes) {
      onPatch(workout.id, { notes: trimmed });
    }
  }

  function handleAddExercise(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = newExercise.trim();
    if (!trimmed) return;
    onPatch(workout.id, { addExercise: trimmed });
    setNewExercise("");
  }

  return (
    <li className="group rounded-2xl border border-white/[0.08] bg-panel/80 p-4 backdrop-blur-md transition-all hover:border-indigo-400/30">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {editingTitle ? (
            <input
              value={titleDraft}
              autoFocus
              onChange={(event) => setTitleDraft(event.target.value)}
              onBlur={commitTitle}
              onKeyDown={(event) => {
                if (event.key === "Enter") commitTitle();
                if (event.key === "Escape") {
                  setTitleDraft(workout.title);
                  setEditingTitle(false);
                }
              }}
              aria-label="Workout title"
              className="w-full rounded-lg border border-indigo-400 bg-canvas px-2.5 py-1 text-sm font-semibold text-white outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setTitleDraft(workout.title);
                setEditingTitle(true);
              }}
              title="Click to rename workout"
              className="text-left text-sm font-semibold text-white hover:text-indigo-200"
            >
              {workout.title}
            </button>
          )}
          <div className="mt-1 flex items-center gap-2 text-xs text-muted">
            <span>{formatDateKey(workout.date)}</span>
            <span>·</span>
            <span className={pct === 100 ? "font-medium text-emerald-300" : ""}>
              {done}/{workout.exercises.length} exercises
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onEdit(workout.id)}
            aria-label={`Edit "${workout.title}"`}
            title="Edit date or exercises"
            className="rounded-lg p-1.5 text-muted transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            <Pencil className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(workout.id, workout.title)}
            aria-label={`Delete "${workout.title}"`}
            className="rounded-lg p-1.5 text-muted transition-colors hover:bg-rose-500/15 hover:text-rose-300"
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>

      <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-gradient-to-r from-indigo-400 via-violet-400 to-emerald-400 transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>

      <ul className="mt-3 space-y-1">
        {workout.exercises.map((exercise) => (
          <li key={exercise.id}>
            <button
              type="button"
              onClick={() => onToggleExercise(workout.id, exercise.id)}
              role="checkbox"
              aria-checked={exercise.done}
              className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-white/[0.04]"
            >
              <span
                className={`grid size-4.5 shrink-0 place-items-center rounded-md border transition-all ${
                  exercise.done
                    ? "border-transparent bg-gradient-to-br from-indigo-400 to-emerald-400 text-canvas"
                    : "border-white/20 bg-canvas/50 text-transparent"
                }`}
              >
                <Check className="size-3" strokeWidth={3} />
              </span>
              <span
                className={`text-sm ${
                  exercise.done ? "text-muted line-through" : "text-slate-100"
                }`}
              >
                {exercise.name}
              </span>
            </button>
          </li>
        ))}
      </ul>

      <form onSubmit={handleAddExercise} className="mt-2.5 flex items-center gap-1.5">
        <input
          value={newExercise}
          onChange={(event) => setNewExercise(event.target.value)}
          placeholder="+ Add exercise and press Enter"
          aria-label={`Add exercise to "${workout.title}"`}
          className="flex-1 rounded-xl border border-white/[0.06] bg-canvas/50 px-3 py-1.5 text-xs text-slate-100 outline-none placeholder:text-muted/60 focus:border-indigo-400 focus:bg-canvas"
        />
        {newExercise.trim() ? (
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-indigo-400 to-cyan-400 px-3 py-1.5 text-xs font-semibold text-canvas"
          >
            <Plus className="size-3" /> Add
          </button>
        ) : null}
      </form>

      {editingNotes ? (
        <input
          value={notesDraft}
          autoFocus
          placeholder="Add notes…"
          onChange={(event) => setNotesDraft(event.target.value)}
          onBlur={commitNotes}
          onKeyDown={(event) => {
            if (event.key === "Enter") commitNotes();
            if (event.key === "Escape") {
              setNotesDraft(workout.notes);
              setEditingNotes(false);
            }
          }}
          aria-label="Workout notes"
          className="mt-2.5 w-full rounded-lg border border-indigo-400 bg-canvas px-2.5 py-1 text-xs text-slate-100 outline-none"
        />
      ) : (
        <button
          type="button"
          onClick={() => {
            setNotesDraft(workout.notes);
            setEditingNotes(true);
          }}
          className={`mt-2.5 block w-full border-t border-white/[0.06] pt-2 text-left text-xs ${
            workout.notes
              ? "text-muted hover:text-slate-200"
              : "text-muted/0 transition-colors group-hover:text-muted/65"
          }`}
        >
          {workout.notes || "Add workout note…"}
        </button>
      )}
    </li>
  );
});
