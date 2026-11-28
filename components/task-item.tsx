"use client";

import { memo, useState } from "react";
import { Check, Trash2 } from "lucide-react";
import { CATEGORIES, CATEGORY_DOT, type Category, type Task } from "@/lib/types";

const CATEGORY_BADGE: Record<Category, string> = {
  Office: "bg-indigo-500/15 text-indigo-200 ring-1 ring-indigo-400/25",
  Home: "bg-emerald-500/15 text-emerald-200 ring-1 ring-emerald-400/25",
  Family: "bg-pink-500/15 text-pink-200 ring-1 ring-pink-400/25",
  Personal: "bg-amber-500/15 text-amber-200 ring-1 ring-amber-400/25",
  Health: "bg-cyan-500/15 text-cyan-200 ring-1 ring-cyan-400/25",
  Finance: "bg-violet-500/15 text-violet-200 ring-1 ring-violet-400/25",
};

/**
 * Memoized row with inline auto-save editing for title, description, and category.
 */
export const TaskItem = memo(function TaskItem({
  task,
  onToggle,
  onPatch,
  onDelete,
}: {
  task: Task;
  onToggle: (id: string) => void;
  onPatch: (
    id: string,
    patch: Partial<Pick<Task, "title" | "description" | "category">>,
  ) => void;
  onDelete: (id: string, title: string) => void;
}) {
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(task.title);
  const [editingDesc, setEditingDesc] = useState(false);
  const [descDraft, setDescDraft] = useState(task.description);

  function commitTitle() {
    setEditingTitle(false);
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setTitleDraft(task.title);
      return;
    }
    if (trimmed !== task.title) {
      onPatch(task.id, { title: trimmed });
    }
  }

  function commitDesc() {
    setEditingDesc(false);
    const trimmed = descDraft.trim();
    if (trimmed !== task.description) {
      onPatch(task.id, { description: trimmed });
    }
  }

  return (
    <li
      className={`group flex items-start gap-3 rounded-2xl border px-3.5 py-3.5 backdrop-blur-md transition-all sm:px-4 ${
        task.done
          ? "border-white/[0.04] bg-panel/45 opacity-70"
          : "border-white/[0.08] bg-panel/80 shadow-sm hover:-translate-y-0.5 hover:border-indigo-400/30 hover:bg-panel"
      }`}
    >
      <button
        type="button"
        onClick={() => onToggle(task.id)}
        role="checkbox"
        aria-checked={task.done}
        aria-label={task.done ? `Mark "${task.title}" as open` : `Mark "${task.title}" as done`}
        className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-lg border transition-all ${
          task.done
            ? "border-transparent bg-gradient-to-br from-indigo-400 to-cyan-400 text-canvas shadow-sm shadow-indigo-500/30"
            : "border-white/20 bg-canvas/50 text-transparent hover:border-indigo-400"
        }`}
      >
        <Check className="size-3.5" strokeWidth={3} />
      </button>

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
                setTitleDraft(task.title);
                setEditingTitle(false);
              }
            }}
            aria-label="Task title"
            className="w-full rounded-lg border border-indigo-400 bg-canvas px-2.5 py-1 text-sm font-medium text-white outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setTitleDraft(task.title);
              setEditingTitle(true);
            }}
            title="Click to edit title"
            className={`block w-full break-words text-left text-sm font-medium transition-colors ${
              task.done ? "text-muted line-through" : "text-slate-100 hover:text-white"
            }`}
          >
            {task.title}
          </button>
        )}

        {editingDesc ? (
          <input
            value={descDraft}
            autoFocus
            placeholder="Add details…"
            onChange={(event) => setDescDraft(event.target.value)}
            onBlur={commitDesc}
            onKeyDown={(event) => {
              if (event.key === "Enter") commitDesc();
              if (event.key === "Escape") {
                setDescDraft(task.description);
                setEditingDesc(false);
              }
            }}
            aria-label="Task description"
            className="mt-1.5 w-full rounded-lg border border-indigo-400 bg-canvas px-2.5 py-1 text-xs text-slate-200 outline-none placeholder:text-muted/60"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setDescDraft(task.description);
              setEditingDesc(true);
            }}
            title="Click to add or edit note"
            className={`mt-0.5 block w-full text-left text-xs ${
              task.description
                ? "line-clamp-2 text-muted hover:text-slate-300"
                : "text-muted/0 transition-colors group-hover:text-muted/65"
            }`}
          >
            {task.description || "Add note…"}
          </button>
        )}

        <div className="mt-2.5 flex items-center gap-2">
          <label
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-90 ${CATEGORY_BADGE[task.category]}`}
          >
            <span className={`size-1.5 rounded-full ${CATEGORY_DOT[task.category]}`} />
            <select
              value={task.category}
              onChange={(event) =>
                onPatch(task.id, { category: event.target.value as Category })
              }
              aria-label={`Category for "${task.title}"`}
              className="cursor-pointer bg-transparent text-[11px] text-inherit outline-none"
            >
              {CATEGORIES.map((option) => (
                <option key={option} value={option} className="bg-panel text-slate-100">
                  {option}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1 opacity-100 transition-opacity sm:opacity-50 sm:group-hover:opacity-100">
        <button
          type="button"
          onClick={() => onDelete(task.id, task.title)}
          aria-label={`Delete "${task.title}"`}
          className="rounded-lg p-1.5 text-muted transition-colors hover:bg-rose-500/15 hover:text-rose-300"
        >
          <Trash2 className="size-4" />
        </button>
      </div>
    </li>
  );
});
