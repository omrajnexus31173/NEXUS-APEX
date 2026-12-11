# NEXUS APEX expansion verification

## Stage 2 — existing test requirements

Follow [Stage 2 verification](./stage2-verification.md) for authenticated Automation Centre, Life Timeline, Wealth Goals, two-account RLS isolation, responsive checks, and marker-scoped cleanup. Never use production data as test fixtures. The RLS smoke test requires two dedicated accounts and tokens entered only into hidden terminal prompts.

## Stage 3 — Knowledge Vault

- Add a note with tags, search for it, pin/unpin, edit, reload, then delete.
- Confirm content is only visible in the signed-in owner's view. A second dedicated test account should see no records.

## Stage 3 — Custom Command Center

- Toggle each available panel on and off; reload and sign in from a second browser/device to confirm the selection persists.
- Compare live open-task, wealth, recent activity, and focus-time summaries with the respective modules. Empty/error values are not sample data.

## Stage 3 — Personal Vault

- Upload a small allowed test document and confirm it appears only in the owner's private archive.
- Download it and compare the file contents. Export a ZIP archive; inspect its manifest and file entry. Restore that archive to a dedicated test account and verify it receives fresh owner-scoped objects.
- Attempt read/download from a second test account; expect RLS/storage denial. Delete the test file and confirm the archive entry and object are both gone.
- The bucket is private, object keys begin with the signed-in user's ID, and downloads are issued through short-lived signed links. Supabase storage encrypts at rest; the application does **not** claim end-to-end encryption. File size is limited to 50 MiB each; ZIP exports are limited to 200 MiB total.

## Stage 4 — sync

- With two devices signed into the *same dedicated test account*, add/edit/delete one record from each of Finance, Study, Projects, Calendar, Goals & habits, Notes, Knowledge Vault, Wealth Goals, Personal Vault, and Settings. Confirm saved rows converge without manual reload where the Supabase Realtime connection is available; hard-refresh both devices and verify persisted results. Never use different user accounts to test same-account sync.
- Sign out on one device and sign into a second test account; verify neither account can access the other's records or private file objects.
- RLS-scoped Postgres changes are subscribed across the app tables configured in `supabase_realtime`; reloading a module also fetches the owner-scoped database state. Realtime service health and the authenticated client connection must be healthy for live updates; ordinary database persistence remains independently testable.

## Background automation

A production `pg_cron` job named `nexus-apex-automation-sweep` is configured at `*/15 * * * *`. It runs a `SECURITY DEFINER` wrapper owned by `postgres`, with an empty `search_path`, and no EXECUTE grants to anon or authenticated roles. The wrapper iterates users with enabled automation rules and runs checks with each owner's request subject claim set transaction-locally; each rule's idempotency key prevents duplicate delivery. Verify the first cron run in Supabase Cron run history and use a dedicated test account to confirm notification/history behavior. Current configuration has been inspected; successful job execution and authenticated end-to-end automation remain unverified until a run-history row and dedicated-account results are observed.
