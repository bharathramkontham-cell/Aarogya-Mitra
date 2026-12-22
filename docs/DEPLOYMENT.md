# Deployment Guide — Aarogya Mitra

Beginner-friendly, in order. Never commit real keys — only `.env.example` placeholders belong in Git.

## 1. Supabase project

1. Create a project at supabase.com (any region close to users).
2. Save the **database password** somewhere safe (not in the repo).
3. Get `Project URL` and `anon` public key from **Project Settings → API**.
   - The `anon` key is safe for the browser; RLS is the real guard.
   - **Never** paste the `service_role` key anywhere client-side or into Vercel public env vars.

## 2. Database schema + policies

4. Go to **SQL Editor** and run, in order:
   1. `supabase/migrations/0001_schema_rls.sql`
   2. `supabase/migrations/0002_rpc_functions.sql`
   3. `supabase/migrations/0003_seed_and_reminder_queue.sql`
   4. `supabase/migrations/0004_doctor_access_and_prescriptions.sql`
5. Then verify security: run `supabase/tests/rls_tests.sql` in the same SQL editor — it prints PASS per check or raises an error naming the violated property. Record results in docs/TEST_RESULTS.md §2.
6. **Backup check:** enable daily backups on a paid plan (or set a `pg_dump` cron you own). Confirm you can list and restore a backup before going live. Check weekly.

## 3. Vercel hosting

7. Push the repository to GitHub.
8. In Vercel, choose **New Project → Import Git Repository** and select `Aarogya-Mitra`.
   - Framework preset: **Vite**
   - Root directory: leave it at the repository root (`.`). `package.json`, `index.html`, and `vercel.json` are all at the root.
   - Build command: `npm run build`
   - Output directory: `dist`
9. To use the real Supabase backend, add these environment variables in Vercel (Production + Preview):

   | Name | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | `https://your-ref.supabase.co` |
   | `VITE_SUPABASE_ANON_KEY` | anon key from step 3 |

   Values in `.env.example` document all names; nothing real is stored in the repo. Without these values, the site runs in demo mode with fictional data saved in the browser.
10. Optional local AI support needs no API key or paid AI service. The first opted-in question downloads the quantized [SmolLM2-360M-Instruct model](https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct) (Apache-2.0) from Hugging Face to the user's browser (about 275–390 MB); prompts remain on-device. The small English-only model may make mistakes. Users can skip the download and still use app navigation and local schedule summaries.
11. Deploy. `vercel.json` already provides SPA rewrites so deep links like `/app/medications` serve the app.

## 4. Auth settings (Supabase)

12. **Authentication → URL Configuration:** set Site URL to the Vercel domain; add redirect `https://your-domain/**` (and the Pages/preview domain).
13. For real verification/reset e-mails: configure SMTP (Authentication → SMTP) using your own provider account. Until then the UI states honestly that e-mail features need SMTP.

## 5. Optional reminders (server-side)

14. **Browser notifications:** client-side, no infra. The service worker `public/sw.js` shows only generic text (no medicine names).
15. **Scheduled server reminders (optional):**
    - Deploy the Edge Function: `supabase functions deploy send-reminders --no-verify-jwt` (it uses the anon key + service role from platform env).
    - Schedule: Database → Cron, daily `0 * * * *` hourly:
      `select net.http_post(url := 'https://your-ref.functions.supabase.co/send-reminders', headers := '{"Authorization":"Bearer <service_role>"}'::jsonb);`
      (Keep the service-role token only in this cron definition, never in the browser.)
    - The function is **deduplicated**: a unique index on `(user_id, scheduled_for, kind)` + insert-first-then-update means repeated runs never double-send.

## 6. Error-log checks (do this weekly)

- Supabase **Logs → Edge function logs**: confirm no unredacted PHI appears (the app redacts health terms before logging; see `src/lib/logger.ts`).
- Vercel **Functions/Build logs**: same check.
- If any error ever contains health information, treat it as a data incident: rotate logs, fix the redaction pattern, and document it.

## 7. Post-deploy verification checklist

- [ ] Landing page renders at the Vercel URL (mobile + desktop).
- [ ] Sign-up with a **fictional** test account works; verification e-mail arrives (if SMTP configured).
- [ ] Sign in → dashboard loads only that account's (fictional) data.
- [ ] Add medication → safety gate blocks schedule generation until confirmed.
- [ ] Log a dose; refill numbers update; export CSV downloads.
- [ ] Invite caregiver (second fictional account) → scopes → accept → visible only in-scoped data → revoke → caregiver instantly blocked.
- [ ] Patient profile → generate one-use code → doctor links → doctor creates prescription → patient sees it and records a dose.
- [ ] `psql -f supabase/tests/rls_tests.sql` → all PASS re-run on production DB.

## Repository shape

The application is the repository root. `package.json`, `vercel.json`, `index.html`, `src/`, `public/`, and `.github/workflows/ci.yml` are at the top level.
