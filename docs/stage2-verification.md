# Stage 2 verification runbook — Windows 10

## Scope and current limits

- Supabase email signup is enabled, but email confirmation is required (`mailer_autoconfirm=false`; unverified sign-ins are disabled). The project auth config reports no custom SMTP host; confirm its configured mail delivery can reach your dedicated test inboxes before signing up. If confirmation emails do not arrive, stop—do not disable confirmation or change project auth settings just to proceed. Use two dedicated inboxes that you control. I have not created accounts or used anyone's existing account.
- A browser check was actually run in sandbox Chromium against the signed-out page only: sign-in, sign-up and reset forms opened; at 1440×1000 and 390×844 there was no horizontal overflow or page error. No credentials were entered. This is **not** a signed-in Stage 2 test.
- The sandbox's outbound allowlist blocks the project's Supabase API, so authenticated tests cannot run from there. The supplied RLS script uses real account JWTs and must be run from your Windows computer, where you can reach Supabase.
- The current Supabase redirect allow-list includes `http://localhost:3000/**`. For predictable confirmation links, run the current Stage 2 working copy locally at `http://localhost:3000/`. The current Arena preview origin is not confirmed to be on the redirect allow-list. Do not broaden project auth redirects just for this test without reviewing the exact origin.
- The Stage 2 work and scripts are still uncommitted in the Arena workspace. I prepared `stage2-windows-test-kit.zip` from the current source and test files; it excludes `.git`, `.env.local`, `node_modules`, and build output. Extract that kit to a separate Windows test folder and use it rather than an older remote-only checkout. Do not commit or push it as part of testing.

## 1. Prerequisites and Windows setup

- Windows 10, Windows Terminal/PowerShell (not PowerShell ISE), Node.js 22.x, npm, and Chrome or Edge.
- Two separate email inboxes for test accounts and two separate browser profiles (or a normal profile plus InPrivate).
- The current Stage 2 source working copy and these files: `scripts/stage2-rls-smoke.mjs`, `scripts/stage2-cleanup.mjs`, and `docs/stage2-verification.md`.
- The four Stage 2 migrations are applied to the configured Supabase project. The app's `.env.local` must contain the project's URL and **publishable/anon key only**. Never use a `service_role` or secret key in this procedure. On Windows, create `.env.local` locally from Supabase Dashboard → Project Settings → API; do not send the key anywhere. `.env.local` is git-ignored.

Download `stage2-windows-test-kit.zip` from the Arena workspace, then in PowerShell:

```powershell
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\stage2-windows-test-kit.zip" -DestinationPath "$env:USERPROFILE\NEXUS-APEX-Stage2-Test" -Force
Set-Location "$env:USERPROFILE\NEXUS-APEX-Stage2-Test"
node --version       # confirm v22.x
npm ci
notepad .env.local   # create this local-only file
```

Put **only** these two app settings in `.env.local`: `NEXT_PUBLIC_SUPABASE_URL=https://uhkvjtzzihkrksxsgbwd.supabase.co` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<your project's publishable key>`. Get the publishable key directly from Supabase Project Settings → API. Do not put a service-role/secret key in this file. Save it, then start the app:

```powershell
npm run dev
```

Keep the dev server running. Use its `http://localhost:3000/` address; if Next reports port 3001 because 3000 is busy, stop only the process you recognize and restart on 3000. Do not stop an unknown process or change Supabase's redirect allow-list as a workaround. If you cannot get the current Stage 2 working copy onto Windows, stop here rather than testing an older build.

## 2. Create and confirm two dedicated test accounts

1. In Profile A, open the local app and choose **Create your account**. Use a dedicated test email inbox and a unique test password. Do the same with a different inbox in Profile B.
2. Open each mailbox yourself and use its Supabase confirmation email. The link should return to `http://localhost:3000/`. If it does not, stop; do not disable confirmation or alter auth settings.
3. Sign in to A in Profile A and B in Profile B. Use freshly created accounts with no existing records. Keep passwords in your password manager only; they are never entered into either script.
4. In each profile, DevTools → Network, select an authenticated `/rest/v1/` request and copy only the `Authorization` header value locally. The scripts accept either the raw JWT or the full `Bearer …` value. Treat it as a short-lived secret: do not save it to a file, shell history, screenshots, clipboard-sync services, chat, or source. Run the script promptly before it expires.

## 3. Two-account RLS and backend smoke test

In an **interactive PowerShell window** at the repository root:

```powershell
node .\scripts\stage2-rls-smoke.mjs
```

Paste A's token at the first hidden prompt and B's at the second. The script prints a non-secret random `S2TEST-…` marker, then uses each account's real session. It creates only disposable marker-prefixed records under A, tests deadline-trigger execution and duplicate suppression, checks a wealth contribution linked to one transaction, attempts B reads/inserts/updates/deletes and B's call to execute A's rule, then attempts cleanup under A's own permissions.

**Expected pass:** the report prints PASS for each assertion and says cleanup was verified. Specifically, B's GET requests return no A rows; B's forbidden inserts are rejected (normally 401/403); B's PATCH/DELETE may return an empty 204 because RLS hides the row, but subsequent A reads must prove nothing changed; B's executor call must not change A's run count. The linked finance transaction remains exactly one row and the wealth balance reflects the entry.

**Expected fail:** any A row visible to B, any unauthorized insert accepted, any A data changed/deleted by B, a B call that changes A's automation history, a duplicate execution for the same task, incorrect wealth balance, or a cleanup failure. The script prints the failed assertion and attempts owner-only cleanup. If a token is expired, sign in again and rerun with fresh tokens. If it reports cleanup failure, use the cleanup instructions below with the printed marker.

The script does not use an admin/service key and does not output tokens or record payloads. It has not been run against your accounts yet.

## 4. Browser workflows (use the same profiles; prefix every test record)

Choose a unique marker for A, for example `S2TEST-20261208-A1B2C3D4E5F6`; use a different marker for B. Put that exact prefix at the start of every test rule, task, project, event, focus-session label, lecture, subject, habit, goal, transaction, budget, and wealth-entry note. Include it in the automation notification message/title too. Use the matching date for the day you test. Never use this marker for non-test data.

### Automation Centre — Account A

Test each of the five supported triggers with its corresponding prefixed source record and the in-app notification action:

1. **Deadline:** set a one-day window. A task due within that window should produce one SENT run and one notification. A task outside the window should produce none.
2. **Habit:** create a daily test habit without today's check-in; use **Check now** and expect a reminder. Add today's check-in and check again; the condition should no longer match.
3. **Budget:** create a current-month category budget with a test category and threshold (for example 50%). Below-threshold expenses should not fire; crossing the threshold should create one run/notification.
4. **Task status:** choose a target status. A task in a different status should not fire; changing it to the target should produce one run/notification.
5. **Goal milestone:** choose a progress threshold. A goal below it should not fire; updating it to/above the threshold should produce one run/notification.

For a matching occurrence, **Check now** a second time: history/notifications must not duplicate. Edit a rule, pause it, confirm no new execution while paused, re-enable it, and delete it. Refresh between operations; saved rule state and history should remain. When a condition does not match, the expected result is no new run and no notification.

For cross-account failure handling, the RLS script verifies that B cannot execute A's rule and that B's direct attempt to record A's match is rejected without changing A's history. Expected: the direct RPC returns an HTTP error (normally 400) and A's run count remains unchanged. Do **not** break shared-project grants/schema or add a failing trigger to manufacture an error. In an isolated staging database, an induced notification-write error should create a `failed` run with a non-empty `error_message` and no notification. This project currently has no database branches, so that internal SQL error-to-failed-history branch remains unverified here.

### Life Timeline — Account A

Create marker-prefixed records in multiple existing modules: focus session, study lecture, completed task, project, calendar event, habit check-in, goal update, and finance transaction. Use one calendar event outside the 7-day window if you want a clear date-range check.

Open **Timeline** and verify:
- all created rows appear under the appropriate type, with plausible source dates/details;
- each source record appears once, including after refresh;
- module filters include/exclude the expected types;
- 7/30/90-day and all-time ranges include/exclude the dated event as expected;
- searching the unique marker/title narrows to those records; clearing search restores the set;
- opening a row's details refers to the same saved source record.

The timeline deduplicates by source module plus row ID; it does not merge distinct records merely because their text is similar.

### Wealth Goals — Account A

1. Create a savings goal with a known target (e.g. ₹500), edit its title/target, and create a debt goal with a known starting balance (e.g. ₹1,000).
2. Add a ₹25 contribution to savings and a ₹100 debt payment. Expected savings balance is ₹25 and funded percentage is 5%; debt remaining is ₹900 and paid-down percentage is 10%.
3. Edit the contribution amount to ₹40: savings balance should become ₹40 (8%). Delete that entry: balance should return to ₹0. Delete/re-add only marker-prefixed test entries as needed.
4. In Finance, create one marker-prefixed ₹25 expense transaction. Link that existing transaction to a contribution. Finance must still show exactly one transaction; the wealth entry should reference it and the balance should move by ₹25. Do not add another transaction for the wealth entry.
5. Refresh, sign out, sign back into A, and confirm both goals and entry history remain. Repeat an independent small record in B and confirm it appears only in B.

### Responsive check

In Edge/Chrome, open DevTools (F12), toggle the device toolbar (Ctrl+Shift+M), and test the above views at a desktop width (e.g. 1440 px) and a mobile width (390 px). Pass means the form/dialog controls remain visible and usable, there is no horizontal page overflow, actions can be completed, and no feature errors appear. The sandbox's automated browser test covered only the signed-out gate; your signed-in checks are still needed.

## 5. Cleanup — remove only test data

1. First delete marker-prefixed goals, entries, automation rules, tasks, finance rows and other records in the app where delete controls exist. Focus-session history has no delete button, so use the owner-scoped cleanup script for it and any leftovers.
2. In the interactive PowerShell window, run once per account/marker:

```powershell
node .\scripts\stage2-cleanup.mjs
```

Paste that account's own session token at the hidden prompt and the exact `S2TEST-…` marker at the visible prompt. The script scopes every query to the token's account ID and deletes only records whose relevant title/name/label/note begins with that marker, plus children of marker-prefixed test habits/subjects/projects/goals. It uses no service-role key, then checks for remaining marker matches. If interrupted, sign in again as the same owner and rerun with the same marker. Never use a broad marker or another person's token. Run once for A and once for B if both created UI fixtures. The helper never deletes the Auth accounts themselves; they remain as empty dedicated test accounts unless you later remove those exact accounts manually from Supabase Auth.
3. Verify the marker returns no rows in Timeline and the relevant modules. Do not clean up records that do not carry your test marker.

## Reporting results

Record only `Account A` / `Account B`, workflow, screen width, expected vs actual, persistence outcome, and PASS/FAIL. Redact email addresses, record IDs if not needed, tokens and all auth material. A Supabase Cron job named `nexus-apex-automation-sweep` is configured to evaluate enabled rules every 15 minutes, including when the app is closed; opening the Centre, **Check now**, and applicable task/habit/transaction/goal writes also trigger checks. The production job configuration is confirmed; a scheduled execution has not yet been observed in its run history, so confirm its first successful run before treating background execution as operationally verified.
