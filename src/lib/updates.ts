import {
  UPDATE_BODY_MAX,
  UPDATE_BODY_MIN,
  UPDATE_TITLE_MAX,
  UPDATE_TITLE_MIN,
} from "./limits.ts";
import type { UpdatePost } from "./types";

export { UPDATE_BODY_MAX, UPDATE_TITLE_MAX };
export const UPDATE_EXCERPT_MAX = 220;
export const UPDATES_PAGE_SIZE = 20;
export const UPDATES_FEED_DEFAULT_LIMIT = 10;
export const UPDATES_FEED_MAX_LIMIT = 50;
export const UPDATES_FEED_CORS_ORIGIN = "https://orphaned-atoms.apps.grok.bot";

export type UpdateFeedItem = {
  id: string;
  title: string;
  excerpt: string;
  date: string;
  permalink: string;
  link_url: string | null;
  link_title: string | null;
  link_image: string | null;
  link_site_name: string | null;
  has_video: boolean;
};

export type UpdateFeedResponse = {
  updates: UpdateFeedItem[];
};

export function updatesPageRange(pageIndex: number, pageSize = UPDATES_PAGE_SIZE) {
  const safePage = Math.max(0, pageIndex);
  const from = safePage * pageSize;
  return { from, to: from + pageSize - 1 };
}

export function updatesPageHasMore(fetchedCount: number, pageSize = UPDATES_PAGE_SIZE) {
  return fetchedCount >= pageSize;
}

export function updatePermalink(origin: string, updateId: string): string {
  return `${origin.replace(/\/+$/, "")}/updates/${encodeURIComponent(updateId)}`;
}

export function excerptFromBody(body: string, max = UPDATE_EXCERPT_MAX): string {
  const collapsed = body.replace(/\s+/g, " ").trim();
  if (collapsed.length <= max) return collapsed;
  return `${collapsed.slice(0, max - 1).trimEnd()}…`;
}

export function parseUpdatesFeedLimit(raw: string | null | undefined): number {
  const parsed = Number.parseInt(raw ?? "", 10);
  if (!Number.isFinite(parsed)) return UPDATES_FEED_DEFAULT_LIMIT;
  return Math.min(UPDATES_FEED_MAX_LIMIT, Math.max(1, parsed));
}

export function mapUpdateRow(row: {
  id: string;
  author_id: string;
  title: string;
  body: string;
  link_url: string | null;
  link_title: string | null;
  link_image: string | null;
  link_site_name: string | null;
  media_url: string | null;
  mime_type: string | null;
  score: number;
  upvotes: number;
  downvotes: number;
  comment_count: number;
  created_at: string;
  updated_at: string | null;
  profiles?: { handle?: string; avatar_url?: string | null } | { handle?: string; avatar_url?: string | null }[] | null;
}): UpdatePost {
  const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
  return {
    id: row.id,
    author_id: row.author_id,
    title: row.title,
    body: row.body,
    link_url: row.link_url,
    link_title: row.link_title,
    link_image: row.link_image,
    link_site_name: row.link_site_name,
    media_url: row.media_url,
    mime_type: row.mime_type,
    score: row.score,
    upvotes: row.upvotes,
    downvotes: row.downvotes,
    comment_count: row.comment_count,
    created_at: row.created_at,
    updated_at: row.updated_at,
    author_handle: profile?.handle,
    author_avatar_url: profile?.avatar_url ?? null,
  };
}

export function toUpdateFeedItem(update: UpdatePost, origin: string): UpdateFeedItem {
  return {
    id: update.id,
    title: update.title,
    excerpt: excerptFromBody(update.body),
    date: update.created_at,
    permalink: updatePermalink(origin, update.id),
    link_url: update.link_url,
    link_title: update.link_title,
    link_image: update.link_image,
    link_site_name: update.link_site_name,
    has_video: Boolean(update.media_url),
  };
}

export function buildUpdatesFeed(updates: UpdatePost[], origin: string, limit: number): UpdateFeedResponse {
  return {
    updates: updates.slice(0, limit).map((update) => toUpdateFeedItem(update, origin)),
  };
}

export function publicFeedCorsHeaders(requestOrigin: string | null): HeadersInit {
  const allowNamed = requestOrigin === UPDATES_FEED_CORS_ORIGIN;
  return {
    "Access-Control-Allow-Origin": allowNamed ? UPDATES_FEED_CORS_ORIGIN : "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
    "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
  };
}

export function validateUpdateInput(input: { title: string; body: string; linkUrl?: string | null }):
  | { ok: true; title: string; body: string; linkUrl: string | null }
  | { ok: false; error: string } {
  const title = input.title.trim();
  const body = input.body.trim();
  const linkUrl = input.linkUrl?.trim() ? input.linkUrl.trim() : null;

  if (title.length < UPDATE_TITLE_MIN || title.length > UPDATE_TITLE_MAX) {
    return { ok: false, error: `Title must be ${UPDATE_TITLE_MIN}–${UPDATE_TITLE_MAX} characters.` };
  }
  if (body.length < UPDATE_BODY_MIN || body.length > UPDATE_BODY_MAX) {
    return { ok: false, error: `Body must be ${UPDATE_BODY_MIN}–${UPDATE_BODY_MAX} characters.` };
  }
  if (linkUrl) {
    try {
      const parsed = new URL(linkUrl);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return { ok: false, error: "Link must start with http:// or https://." };
      }
    } catch {
      return { ok: false, error: "That link is not a valid URL." };
    }
  }
  return { ok: true, title, body, linkUrl };
}

const URL_PATTERN = /https?:\/\/[^\s<]+[^\s<.,;:!?)"'\]]/gi;

export type BodySegment = { type: "text" | "link"; value: string };

export function splitBodyLinks(body: string): BodySegment[] {
  const segments: BodySegment[] = [];
  let lastIndex = 0;
  const matcher = new RegExp(URL_PATTERN);
  let match: RegExpExecArray | null;
  while ((match = matcher.exec(body))) {
    if (match.index > lastIndex) {
      segments.push({ type: "text", value: body.slice(lastIndex, match.index) });
    }
    segments.push({ type: "link", value: match[0] });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < body.length) {
    segments.push({ type: "text", value: body.slice(lastIndex) });
  }
  return segments.length > 0 ? segments : [{ type: "text", value: body }];
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function buildUpdatesRss(updates: UpdateFeedItem[], origin: string): string {
  const items = updates
    .map(
      (update) => `    <item>
      <title>${escapeXml(update.title)}</title>
      <link>${escapeXml(update.permalink)}</link>
      <guid>${escapeXml(update.permalink)}</guid>
      <pubDate>${escapeXml(new Date(update.date).toUTCString())}</pubDate>
      <description>${escapeXml(update.excerpt)}</description>
    </item>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>chuurch updates</title>
    <link>${escapeXml(`${origin.replace(/\/+$/, "")}/updates`)}</link>
    <description>Short notes from chuurch about stories and videos.</description>
${items}
  </channel>
</rss>
`;
}
