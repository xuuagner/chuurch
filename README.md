# chuurch

Ad-free, 9GAG-style meme board and repository. Phase 1 ships a Next.js App Router feed with Hot / New / Top sorting, tag filters, image and MP4 posts, nested comments, voting, admin moderation, and a local demo mode that runs before Supabase is connected.

## Stack

- Next.js (App Router, TypeScript, Tailwind CSS) for Vercel
- Supabase: PostgreSQL, Auth, Storage, Row-Level Security
- Local demo mode when `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are unset
- Production fail-closed configuration error when those keys are missing, unless `NEXT_PUBLIC_ALLOW_DEMO_MODE=true`

## Local demo

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The feed uses 14 starter meme and media posts from `public/demo-memes/`. Voting, commenting, nested replies, submitting, and the Updates list all work against local sample data. A dismissible banner notes that Supabase keys are not connected yet. MP4 upload stays available for videos you add later. Videos autoplay muted when they scroll into view, pause when they leave, and only one plays at a time. Unmute applies for the rest of the visit. Each post can be downloaded, and Share uses the device share sheet when the browser provides one.

Useful scripts:

```bash
npm run typecheck
npm run lint
npm test
npm run test:rls
npm run build
```

## Connect Supabase

1. Create a Supabase project.
2. In the SQL editor, run [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql), then [`supabase/migrations/002_production_rls.sql`](supabase/migrations/002_production_rls.sql), then [`supabase/migrations/003_profile_avatars.sql`](supabase/migrations/003_profile_avatars.sql), then [`supabase/migrations/004_updates.sql`](supabase/migrations/004_updates.sql). `001` creates `profiles`, `posts`, `votes`, `comments`, vote/comment triggers, the public `memes` storage bucket, and RLS policies. `002` is additive: it keeps vote and comment counters accurate for ordinary users, blocks forged post fields, locks moderation to admins, adds feed indexes, and fail-closes storage uploads that omit size metadata. `003` is additive: it adds optional `profiles.avatar_url`, a public `avatars` storage bucket (JPG/PNG/WebP/GIF, 2 MB), owner-only write policies, and a profile column guard so users can update `display_name` and `avatar_url` without changing `handle` or `role`. `004` is additive: it adds the admin-only `updates` table, lets votes and comments target either a post or an update, and keeps RLS on the new table.
3. Copy [`.env.example`](.env.example) to `.env.local` and fill in:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-only, used by the bulk importer)
4. In Supabase Auth, enable Email magic links and/or email+password. Add these redirect URLs:
   - `http://localhost:3000/auth/callback`
   - `https://chuurch-drab.vercel.app/auth/callback`
   - each Vercel preview URL as `https://<preview-host>/auth/callback`
   Sign-up and magic-link emails redirect to `/auth/callback`. Failures return to `/?auth_error=...`.
5. To use passkeys, keep Passkey authentication enabled. Set the Relying Party ID to the site host (`chuurch-drab.vercel.app` in production, `localhost` for local live-mode checks) and list the matching origins, including preview URLs you intend to test. Signed-in users can add a passkey from the header; the sign-in page offers **Sign in with Passkey** when the browser supports WebAuthn.
6. Restart `npm run dev`. Sign in, then submit a meme.

Promote an admin after the first sign-in:

```sql
update public.profiles
set role = 'admin'
where handle = 'your-handle';
```

Storage allowlist: `image/jpeg`, `image/png`, `image/gif`, `image/webp`, `video/mp4`. Caps: 10 MB for images, 25 MB for MP4. Optional profile pictures use the `avatars` bucket: JPG, PNG, WebP, or GIF up to 2 MB. Sign-up never requires an avatar.

## Deploy on Vercel

1. Push this repository to GitHub.
2. Import the project in Vercel. Framework preset: Next.js.
3. Add the same `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` environment variables. Do not add the service role key to Vercel unless a server job needs it.
4. Deploy. Production fails closed with a configuration error if those public keys are missing. Set `NEXT_PUBLIC_ALLOW_DEMO_MODE=true` only when you intentionally want Demo Mode on a production deployment.
5. Add the production and preview `/auth/callback` URLs to the Supabase Auth redirect allow list so confirmation and magic-link emails can return to the deployed host.

## Updates

Admins publish short notes at `/updates`. Each note has a title, body, optional external link (Open Graph preview fetched on save), and an optional MP4 clip that uses the same muted feed autoplay as memes. Visitors vote and comment with the same rules as meme posts.

Public JSON: `GET /api/updates?limit=N` (default 10, max 50). RSS: `GET /api/updates/rss`.

## Bulk archive import

Drop a folder of saved memes (JPG, PNG, GIF, WebP, MP4) and import them from any device. The importer walks subfolders, strips image metadata, and keys Storage objects by content hash so a re-run never creates duplicate posts.

Preview the plan offline (no Supabase keys required):

```bash
node scripts/bulk-import.mjs ./old-memes --dry-run --tags archive
```

Live import (reads `.env.local` when present):

```bash
node scripts/bulk-import.mjs ./old-memes --author-handle xuuagner --tags archive
```

Subfolder names become lowercase tags (`funny/space/meme.jpg` → `funny`, `space`) and merge with `--tags`. `posts.tag` stays one of Classic, Video, Gaming, Tech, Chaos, or Archive: a matching folder/CLI tag wins, otherwise videos use `Video` and images use `Archive`. `--tag` still overrides that schema tag.

Other flags:

- `--author-handle <handle>` or `--author-id <uuid>` (`--author` is an alias for the UUID). Defaults to `IMPORT_AUTHOR_ID`, then handle `xuuagner`, then the first admin profile.
- `--manifest <path>` to choose the JSON skip list. Default: `<folder>/.chuurch-import-manifest.json`.
- `--dry-run` prints scanned counts, planned uploads (title, media type, tags, hash prefix, size), duplicates, skipped files, and warnings.

Storage paths are `<authorId>/<sha256>.<ext>` in the `memes` bucket. Images are hashed after EXIF/metadata stripping. Live runs also skip hashes already present on `posts.media_url`. Transient upload/insert failures retry with backoff; if the DB insert fails after upload, the Storage object is deleted.

## Demo media

Starter images live in `public/demo-memes/`. The demo feed is image posts for now. MP4 files still upload through Submit, autoplay muted on loop when scrolled into view, and import through `scripts/bulk-import.mjs`. Each post has Download and Share actions; Share copies `/post/<id>` when the native share sheet is unavailable.

## License

MIT. See [LICENSE](LICENSE).
