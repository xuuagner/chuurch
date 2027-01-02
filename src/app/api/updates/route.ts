import { getCachedUpdateFeed } from "@/lib/updates-feed-server";
import { parseUpdatesFeedLimit, publicFeedCorsHeaders } from "@/lib/updates";

function requestOrigin(request: Request): string {
  return new URL(request.url).origin;
}

export async function OPTIONS(request: Request) {
  return new Response(null, {
    status: 204,
    headers: publicFeedCorsHeaders(request.headers.get("origin")),
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const limit = parseUpdatesFeedLimit(url.searchParams.get("limit"));
  const origin = requestOrigin(request);
  const headers = publicFeedCorsHeaders(request.headers.get("origin"));

  try {
    const updates = await getCachedUpdateFeed(limit, origin);
    return Response.json({ updates }, { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load updates.";
    return Response.json({ error: message }, { status: 500, headers });
  }
}
