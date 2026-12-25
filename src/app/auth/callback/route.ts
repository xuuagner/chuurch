import { NextResponse } from "next/server";
import { resolveAuthCallbackRedirect } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const supabase = await createServerSupabase();
  const redirectTo = await resolveAuthCallbackRedirect(url, supabase);
  return NextResponse.redirect(redirectTo);
}
