# Daily (TrackLoop)

A personal **task and fitness tracker** built with Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, and IndexedDB via Dexie. All user data stays in your browser's IndexedDB (`daily` database).

## Features

- **Tasks (`/`)** — create, edit, complete, and delete tasks across 6 categories (`Office`, `Home`, `Family`, `Personal`, `Health`, `Finance`), with collapsible sidebar navigation and open-task counts.
- **Fitness (`/fitness`)** — log workouts with date, notes, and interactive exercise checklists against a 3-workout weekly goal, plus a daily weight (kg) and steps log.
- **Admin (`/admin`)** — password-protected IndexedDB console to inspect `tasks`, `workouts`, and `metrics`, inline-edit tasks, export/import JSON backups, and clear tables.

## Run locally

```bash
npm install
npm run dev      # http://localhost:3000
```

Other scripts:

```bash
npm run build      # production build
npm run start      # serve the production build
npm run typecheck  # tsc --noEmit
```

## Admin authentication & Vercel deployment

1. Set **`ADMIN_PASSWORD`** in `.env.local` locally (see `.env.example`) or in your deployment environment variables on Vercel.
2. `/admin` stays locked until `ADMIN_PASSWORD` is configured. Signing in at `/admin/login` verifies the password via `/api/admin-auth` and issues an 8-hour HMAC-SHA256 signed `HttpOnly` cookie (`admin_session`), checked by `proxy.ts`.
3. `vercel.json` pins the Next.js framework preset and `package.json` specifies Node `>=22.13.0`.

## Project structure

```text
app/
  layout.tsx              root layout, TaskProvider, Sidebar
  globals.css             Tailwind CSS 4 theme tokens
  page.tsx                Tasks view (/)
  fitness/page.tsx        Fitness view (/fitness)
  admin/page.tsx          Admin IndexedDB console (/admin)
  admin/login/page.tsx    Admin password login (/admin/login)
  api/admin-auth/route.ts POST/DELETE admin session cookie
components/
  sidebar.tsx             collapsible navigation + category filters
  task-provider.tsx       IndexedDB-backed task state
  tasks-view.tsx          task list + create/edit/delete
  task-form.tsx           task create/edit form
  task-item.tsx           memoized task row
  fitness-provider.tsx    IndexedDB-backed workouts & daily metrics state
  fitness-view.tsx        weekly workout progress + workout list
  workout-form.tsx        workout & exercise checklist form
  workout-item.tsx        workout card with interactive exercise checks
  metrics-panel.tsx       daily weight & steps form and recent log
  admin-view.tsx          multi-table IndexedDB console + JSON backup/restore
  admin-login.tsx         admin login form
lib/
  db.ts                   Dexie schema (tasks, workouts, metrics) + legacy migration
  types.ts                shared TypeScript types & category config
  fitness.ts              local calendar date & week helpers
  admin-auth.ts           constant-time comparison & HMAC session signing
proxy.ts                  route protection for /admin/*
```
