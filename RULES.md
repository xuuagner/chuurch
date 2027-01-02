# RULES.md — Project Logic & Constraints

## 1. Non-Negotiables
- **Ad-free:** Keep the site free of advertising.
- **Row-level security:** Keep Supabase RLS enabled on every exposed table and on storage. Ordinary users may create or change only their own content; moderation and role changes stay with admins.
- **Service role key:** `SUPABASE_SERVICE_ROLE_KEY` is server-only. Never put it in client code, browser bundles, logs, or any `NEXT_PUBLIC_*` variable; browsers use only the public anon key.
- **Out of Scope:** Ads and uploads in formats other than JPG, PNG, GIF, WebP, and MP4.

## 2. Core Numbers & Thresholds
- **Images:** JPG, PNG, GIF, and WebP, up to 10 MB. MP4 videos up to 25 MB.
- **Avatars:** JPG, PNG, WebP, and GIF, up to 2 MB; optional on sign-up.
- **Text:** Post titles 1–140 characters; comments 1–2,000 characters, after trimming. Update titles use the same 1–140 limit; update bodies are 1–4,000 characters, after trimming.
- **Votes:** `1` or `-1`.

## 3. State & Edge Cases
- **Normal Flow:** Browse Hot / New / Top with tag filters -> sign in -> submit media -> comment or vote -> admins moderate when needed. Updates are a separate newest-first list: visitors read, vote, and comment; only admins create, edit, or delete them.
- **Local demo:** With neither Supabase URL nor anon key set, local development uses demo data. Preserve demo mode for development.
- **Missing production configuration:** Production fails closed with a configuration error, unless `NEXT_PUBLIC_ALLOW_DEMO_MODE=true`.
- **Hidden content:** Public readers see only published posts and comments.
- **Uploads missing size metadata:** Storage rejects the upload.
- **Repeated bulk import:** Preview with `--dry-run`; a live import strips metadata and must not create duplicate posts.

## 4. Data & Naming Conventions
- **Identifiers:** camelCase in TypeScript; snake_case for database tables and columns. Migrations are numbered `supabase/migrations/001_...`; make schema changes in a new numbered migration.
- **Posts:** Tags are `Classic`, `Video`, `Gaming`, `Tech`, `Chaos`, and `Archive`; statuses are `published` and `hidden`; roles are `user` and `admin`.
- **Asset Paths:** Demo media in `public/demo-memes/`; uploaded media in the `memes` storage bucket; avatars in the `avatars` bucket.
- **Single Source:** Do not hardcode values listed in Section 2 in multiple files.
