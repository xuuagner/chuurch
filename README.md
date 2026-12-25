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

Open [http://localhost:3000](http://localhost:3000). The feed uses 14 starter meme and media posts from `public/demo-memes/`. Voting, commenting, nested replies, and submitting all work against local sample data. A dismissible banner notes that Supabase keys are not connected yet. MP4 upload, muted auto-loop playback, and the mute toggle stay available for videos you add later.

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
2. In the SQL editor, run [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql), then [`supabase/migrations/002_production_rls.sql`](supabase/migrations/002_production_rls.sql). `001` creates `profiles`, `posts`, `votes`, `comments`, vote/comment triggers, the public `memes` storage bucket, and RLS policies. `002` is additive: it keeps vote and comment counters accurate for ordinary users, blocks forged post fields, locks moderation to admins, adds feed indexes, and fail-closes storage uploads that omit size metadata.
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

Storage allowlist: `image/jpeg`, `image/png`, `image/gif`, `image/webp`, `video/mp4`. Caps: 10 MB for images, 25 MB for MP4.

## Deploy on Vercel

1. Push this repository to GitHub.
2. Import the project in Vercel. Framework preset: Next.js.
3. Add the same `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` environment variables. Do not add the service role key to Vercel unless a server job needs it.
4. Deploy. Production fails closed with a configuration error if those public keys are missing. Set `NEXT_PUBLIC_ALLOW_DEMO_MODE=true` only when you intentionally want Demo Mode on a production deployment.
5. Add the production and preview `/auth/callback` URLs to the Supabase Auth redirect allow list so confirmation and magic-link emails can return to the deployed host.

## Bulk archive import

Drop a folder of old saved memes (JPG, PNG, GIF, WebP, MP4) and import them in one command:

```bash
node scripts/bulk-import.mjs ./old-memes --tag Archive
```

The script reads `.env.local` when present, uploads each file to the `memes` bucket, and inserts a published `posts` row. Optional flags:

- `--author <profile-uuid>` to choose the owner. Defaults to the first admin profile, or `IMPORT_AUTHOR_ID`.
- `--tag Classic|Video|Gaming|Tech|Chaos|Archive`
- `--dry-run` to list files without uploading

MP4 files tagged `Archive` are stored as `Video` so they appear in the Video filter.

## Demo media

Starter images live in `public/demo-memes/`. The demo feed is image posts for now. MP4 files still upload through Submit, play muted on auto-loop with a mute toggle, and import through `scripts/bulk-import.mjs`.

## License

MIT. See [LICENSE](LICENSE).
