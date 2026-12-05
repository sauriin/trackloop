# TrackLoop

A clean Black & White task tracker & live auto-updating wallpaper built with Next.js 16 (App Router), React 19, TypeScript, and Tailwind CSS 4.

## Features

- **3-field task form**:
  1. **Task** — title of what needs to be done
  2. **Type** — **General** or **Timeline**
  3. **Date & Time** — shown when **Timeline** is selected
- **Auto-updating Today highlight**: Timeline tasks scheduled for today automatically move to the top inside a high-contrast black **Today** highlight block with their scheduled time.
- **Live Wallpaper Image Endpoint (`/api/wallpaper`)**:
  - Dynamically generates a crisp Black & White PNG (`1080×2400` phone or `1920×1080` desktop) directly from your saved tasks.
  - Connect it once from **Android Automate** or **iPhone Shortcuts** so your lock-screen wallpaper updates automatically every day without manually downloading images.

## Run locally

```bash
npm install
npm run dev      # http://localhost:3000
```

## Vercel deployment

Connect a **Neon Postgres** database in Vercel (**Storage → Create Database → Neon**) so `/api/tasks` and `/api/wallpaper` share your tasks on Vercel (`DATABASE_URL`). Locally, tasks persist in `data/trackloop.db` (`node:sqlite`).
