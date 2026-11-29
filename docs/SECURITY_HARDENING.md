# Security and production-readiness review

Last reviewed: 2026-11-29

## Authentication architecture

The username-only authentication implementation is published on the production website. The public account UI asks only for a nickname and password; an email address is not requested. Supabase Auth still provides password hashing, access/refresh tokens, and session handling. The username-auth Edge Function assigns a random opaque identifier under the reserved `.invalid` domain internally; the identifier is not derived from the nickname and is never shown or used for mail. The nickname-to-identifier mapping is stored in a table inaccessible to browser roles.

The Edge Function validates requests, restricts browser origins to the production site, rate-limits registrations, tracks failed login attempts by nickname and IP hash, and requires a one-time server-validated CAPTCHA after three incorrect passwords. CAPTCHA answers are stored as hashes and expire after five minutes. The Edge Function is public by design (`verify_jwt=false`) because it handles registration and login; privileged operations use the service-role key only server-side.

**Remaining Auth warning:** Rechecked in Supabase on 2026-11-29; leaked-password protection is still disabled. Enable it in Supabase Dashboard → Authentication → Security and Protection if the project's plan exposes the setting. The connected management tools do not expose this Auth toggle.

**Important limitation:** there is no email address or other account-recovery channel. A user who forgets their password cannot self-recover the account. Users can change their password while signed in.

## Other application protections

- The browser contains only the public Supabase publishable key; no service-role key is present in public client code.
- User profiles and notes have owner-only RLS.
- The private `study-avatars` Storage bucket restricts each user's objects to their own UUID folder.
- Public analytics inserts are restricted to the supported visitor identity: an event may be anonymous (`user_id` null) or attributed only to `auth.uid()`. The table's existing constraints bound event names, page paths, and labels; only allowlisted admins can read events.
- Course read policies restrict learners to published courses, modules, lessons, and exercises. Admin writes are checked against the `site_admins` allowlist.
- Correct exercise answers remain in the private schema and are checked through authenticated Edge Functions.
- Exercise answer checking has a per-user request limit, bounded request bodies, UUID and answer-size validation, published-content checks, and non-cacheable responses.
- Future public-schema objects created by the migration role have restrictive default privileges.
- `admin_dashboard_data()` is intentionally executable by signed-in users because the admin dashboard calls it through Supabase RPC. The `SECURITY DEFINER` function checks `auth.uid()` against `site_admins` before returning anything; the allowlist table has RLS and users can read only their own grant, with no browser insert/update permission. The Supabase Advisor warning is therefore expected for this guarded admin-only function; revoking `EXECUTE` would break the dashboard unless its access model is redesigned.
- The admissions tools page is published at `/admissions.html`. Exam scores use the existing `study_profiles` sync. Comparison selections, career-test results, separate OGE/EGE preparation plans, the latest mock result, the last 30 attempts, and up to 50 repeatable mistakes are stored in the per-user `study_profiles.admissions_data` JSONB column when signed in; signed-out use remains on the current device. The existing owner-only `study_profiles` RLS policies protect the new column, and the payload is capped at 128 KiB.

## Live Supabase verification (2026-11-29)

- The managed project reported `ACTIVE_HEALTHY` on PostgreSQL 17.
- All 14 tables in the exposed `public` schema have RLS enabled. Username mappings, signup/login attempt records, and CAPTCHA records explicitly deny browser-role access. Learner profile, notes, progress, and enrolment policies are owner-scoped; course content is readable only when published (or by an allowlisted admin); admin writes are restricted to the `site_admins` allowlist.
- The `study-avatars` Storage bucket is private, limited to 400 KiB, and accepts JPEG, PNG, WebP, and GIF. Its read/write/delete policies restrict objects to the authenticated user's UUID folder.
- Security Advisor currently reports two warnings: the intentionally guarded `public.admin_dashboard_data()` SECURITY DEFINER RPC is executable by `authenticated` (but not `anon`) and checks `auth.uid()` against `site_admins`; leaked-password protection remains disabled. The RPC warning is documented rather than blindly removed because the dashboard uses it and its body performs the admin check.
- Performance Advisor reports three INFO-level unused indexes: `course_enrollments_course_id_idx`, `lesson_progress_lesson_id_idx`, and `auth_login_captchas_expiry_idx`. Do not drop them solely from this snapshot; usage may be low because the project is new. Health Advisor returned no findings.

## Important limits

This is a source-code and managed-database review, not a penetration test or certification. The live site's HTTP response headers, DNS, TLS, hosting account, backups, and complete browser behavior have not been independently verified from this environment.

The repository contains a custom-domain `CNAME` and is structured as a GitHub Pages static site. Before commercial operation, consider a commercial host that supports server-side response headers, observability, deployment controls, and an appropriate service agreement. Do not treat a meta tag as a substitute for HTTP security headers.

## Recent publication and validation

- PR #22 (catalogue missing-data copy and shorter institution names) was merged into `main` on 2026-11-29.
- PR #29 (admissions tools and calmer shared UI) was merged into `main`; its GitHub Pages deployment and repository site checks completed successfully.
- PR #35 separated OGE/EGE mock banks and added attempt history; PR #36 added repeatable mistake review.
- PR #37 added typed-answer checking, account-safe admissions-state hydration, and asynchronous full-catalogue loading. It was merged into `main` on 2026-11-29; the Pages build and deploy, Site checks, PR CodeQL, and catalogue refresh completed successfully.
- The scheduled catalogue refresh completed successfully. Its optional admissions-import test job was skipped on earlier runs; later runs on the PR #37 head completed the admissions-import test successfully.

## Remaining production checks

1. Complete real-browser tests for registration, duplicate nicknames, sign-in, CAPTCHA after three failures, password change, session restore, and cross-account isolation.
2. Re-run Supabase Advisors after future schema changes. The 2026-11-29 live check is recorded above; the leaked-password setting still needs a dashboard-level change.
3. Configure GitHub branch protection/rulesets and require successful checks before merging production changes.
4. Configure tested database backups/PITR, perform a restore drill, and keep an incident-response and key-rotation procedure.
5. Add production monitoring, error tracking, uptime alerts, privacy/terms notices as applicable, and a documented data-retention/deletion process.
6. Obtain an independent security review before accepting substantial payments or storing sensitive learner information.
7. Test the new admissions page and core catalogue/account flows in desktop and mobile browsers, including empty and partially populated data states.
8. Test admissions-workspace cloud sync, anonymous-to-account migration, and account-switch isolation in real browsers; verify that signing out clears cached admissions data and signing in restores only the current account's data.

## Deploying changes safely

- Keep production changes in pull requests.
- Run repository validation and syntax checks before merging.
- Keep service keys only in Supabase-managed secrets or a trusted server secret store.
- Re-run Supabase Security and Performance Advisors after schema/policy changes.
- Never merge an untested migration or deploy an untested authentication flow to users.
