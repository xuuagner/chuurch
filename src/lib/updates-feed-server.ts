import { createClient } from "@supabase/supabase-js";
import { cacheLife } from "next/cache";
import { getRuntimeMode, getSupabasePublicEnv } from "./config";
import { DEMO_UPDATES } from "./demo-data";
import { mapUpdateRow, type UpdateFeedItem, buildUpdatesFeed } from "./updates";
import type { UpdatePost } from "./types";

async function readPublishedUpdates(limit: number): Promise<UpdatePost[]> {
  const mode = getRuntimeMode();
  if (mode === "demo") {
    return [...DEMO_UPDATES]
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, limit);
  }
  if (mode !== "live") return [];

  const env = getSupabasePublicEnv();
  if (!env) return [];
  const supabase = createClient(env.url, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase
    .from("updates")
    .select("*, profiles:author_id(handle, avatar_url)")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((row) => mapUpdateRow(row));
}

export async function getCachedUpdateFeed(limit: number, origin: string): Promise<UpdateFeedItem[]> {
  "use cache";
  cacheLife("minutes");
  const updates = await readPublishedUpdates(limit);
  return buildUpdatesFeed(updates, origin, limit).updates;
}
