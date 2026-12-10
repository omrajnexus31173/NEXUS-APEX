# NEXUS APEX

**YOUR LIFE. ONE SYSTEM.** — a vibrant personal-management workspace starter built with Next.js, TypeScript, Supabase, and Recharts.

## Run locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

Set a Supabase URL and anon/publishable key in `.env.local` to enable the data client. Without credentials, quick-add entries are persisted locally in this browser and are clearly identified as device-only. Never put `SUPABASE_SERVICE_ROLE_KEY` or `OPENAI_API_KEY` in a `NEXT_PUBLIC_` variable.

## Database

Migrations are in `supabase/migrations/`. The NEXUS APEX Supabase project is provisioned in `ap-south-1`. Applied migrations create 21 user-owned tables, owner RLS, a private 20 MB `user-files` bucket, signup profile defaults, update timestamps, and same-owner foreign key constraints for subject/project/habit relationships. Confirm the target project before applying migrations elsewhere.

## Verification

- `npm run test` — pure finance and attendance calculation tests
- `npm run lint`
- `npm run typecheck`
- `npm run build`
- `npm audit --audit-level=moderate`

## Current implementation boundary

The responsive app now has authenticated table-level CRUD screens for transactions, budgets, savings goals, subjects, chapters, study lectures, assignments, attendance records, projects, tasks (Kanban drag-and-drop), calendar events, goals, habits, habit logs, folders, notes, notifications and private attachments. The dashboard displays queried finance, study-time, attendance, task, goal and event data. Finance/budget, attendance, streak and recurring-date calculations have unit coverage. The AI route is server-side and session/RLS scoped; it returns a clear setup error until `OPENAI_API_KEY` is configured.

Still outstanding: personalized saved dashboard widget layout/resizing, cross-module universal search, notification delivery/reminders, Focus Mode, complete timeline event generation, full-data pagination for analytics, file bytes in backup archives, actual AI provider testing, and end-to-end browser and two-user RLS/storage verification. Module CRUD has not yet been manually exercised against Supabase with signed-in accounts. Deployment has not been performed.

For AI locally, set `OPENAI_API_KEY` in `.env.local` (server only; never `NEXT_PUBLIC_`). For a future Vercel deploy, add it as a Sensitive environment variable in the NEXUS APEX Vercel project after that project exists, then redeploy.
