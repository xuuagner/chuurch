# AGENTS.md — Repository Rules

## 1. Project Scope
- **Project:** chuurch
- **Stack:** Next.js 16 / React / TypeScript / Tailwind CSS / Supabase / Vercel
- **Goal:** An ad-free meme board with image, GIF, and MP4 posts, threaded comments, and voting.

## 2. Context Isolation & Boundaries
- Treat Obsidian vaults and `docs/reference/` as **read-only**.
- Only edit files inside the task's explicitly scoped folder.
- Do not modify `.env`, API keys, or unrelated directories.
- Ask before deleting files, renaming assets, or running destructive terminal commands.
- Keep personal names and local machine paths out of code, branding, and documentation; use `xuuagner` when an owner handle is needed.
- Never commit secrets, API keys, tokens, private keys, or keystores, and never expose privileged credentials to client code. A placeholder-only `.env.example` is allowed.
- **License:** MIT. Keep the existing [LICENSE](LICENSE); do not change it without the owner's approval.
- Apply database migrations to hosted Supabase databases, run live bulk imports, or deploy to production only with the owner's approval.

## 3. Source of Truth
- Read [RULES.md](RULES.md) before making logic or architecture changes, and follow it.
- Do not rely on prior chat history for rules or decisions.
- Separate verified facts from provisional ones. Cite sources for specifications and do not invent missing values.
- Setup and usage: [README.md](README.md). Keep the Next.js-generated blocks at the end of this file and read the installed Next.js docs they point to before writing code.

## 4. Workflow & Safety
- **Plan first:** Plan and define scope with the owner before building, refactoring, or executing major changes. Confirm the goal, the files or folders involved, and what "done" looks like. Start only after approval, and stop for approval at each phase gate.
- **Policy:** Request review on diffs before finalizing edits.
- **Checkpoints:** Assume changes are committed to Git before and after each task.
- **Git:** Work on a branch and open a pull request into protected `main`. Never push directly to `main`. Never merge pull requests; only the repository owner merges.
- **Commits:** Check `.gitignore` before committing. Use a noreply email address for commits, never a personal Gmail address.
- **Tests:** Run the test and build commands below after code changes and report the exact output.
- **Output:** Keep responses concise—list changed files and any open issues. Summarize changes in plain English.

**Commands** (run from the repository root)

Setup and run:

```bash
npm ci
npm run dev
```

Test and build:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

Run `npm run test:rls` for Supabase changes. It requires local PostgreSQL and drops and recreates the local test database `chuurch_rls_test` (or the database named by `CHUURCH_RLS_DB`).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
