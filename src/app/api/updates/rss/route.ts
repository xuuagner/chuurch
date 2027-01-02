import { getCachedUpdateFeed } from "@/lib/updates-feed-server";
import { buildUpdatesRss, parseUpdatesFeedLimit, publicFeedCorsHeaders } from "@/lib/updates";

export async function OPTIONS(request: Request) {
  return new Response(null, {
    status: 204,
    headers: publicFeedCorsHeaders(request.headers.get("origin")),
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const limit = parseUpdatesFeedLimit(url.searchParams.get("limit") ?? "20");
  const origin = url.origin;
  const headers = {
    ...publicFeedCorsHeaders(request.headers.get("origin")),
    "Content-Type": "application/rss+xml; charset=utf-8",
  };

  try {
    const updates = await getCachedUpdateFeed(limit, origin);
    return new Response(buildUpdatesRss(updates, origin), { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load updates.";
    return new Response(message, { status: 500, headers });
  }
}
