import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Email verification landing route. Supports both link styles Supabase can send:
 *  - token_hash + type (recommended email template, works across browsers)
 *  - code (PKCE flow default)
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  const nextParam = searchParams.get("next") ?? "/chats";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/chats";

  const supabase = await createSupabaseServerClient();

  let error: Error | null = null;
  if (tokenHash && type) {
    ({ error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash }));
  } else if (code) {
    ({ error } = await supabase.auth.exchangeCodeForSession(code));
  } else {
    error = new Error("Missing verification token");
  }

  if (error) {
    const url = new URL("/login", origin);
    url.searchParams.set("error", "That verification link is invalid or has expired. Try signing in or sign up again.");
    return NextResponse.redirect(url);
  }

  return NextResponse.redirect(new URL(next, origin));
}
