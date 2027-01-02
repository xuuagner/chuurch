import { isDemoMode, isLiveMode } from "@/lib/config";
import { fallbackPreview } from "@/lib/link-preview";
import { fetchLinkPreview } from "@/lib/link-preview-fetch";
import { createServerSupabase } from "@/lib/supabase/server";

export async function POST(request: Request) {
  let url = "";
  try {
    const body = (await request.json()) as { url?: string };
    url = typeof body.url === "string" ? body.url.trim() : "";
  } catch {
    return Response.json({ error: "Send a JSON body with a url." }, { status: 400 });
  }

  if (!url) {
    return Response.json({ error: "Add a link to preview." }, { status: 400 });
  }

  if (isLiveMode()) {
    const supabase = await createServerSupabase();
    if (!supabase) {
      return Response.json({ error: "chuurch is not configured." }, { status: 503 });
    }
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return Response.json({ error: "Sign in to preview a link." }, { status: 401 });
    }
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (profile?.role !== "admin") {
      return Response.json({ error: "Only admins can preview links for updates." }, { status: 403 });
    }
  } else if (!isDemoMode()) {
    return Response.json({ error: "chuurch is not configured." }, { status: 503 });
  }

  try {
    const preview = await fetchLinkPreview(url);
    return Response.json(preview);
  } catch {
    return Response.json(fallbackPreview(url));
  }
}
