"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { env } from "@/lib/env";

export type TypedSupabaseClient = SupabaseClient<Database>;

let client: TypedSupabaseClient | undefined;

/** Browser-side Supabase client (singleton). */
export function getSupabaseBrowserClient(): TypedSupabaseClient {
  if (!client) {
    client = createBrowserClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
      realtime: {
        // Our ConnectionManager owns reconnection; keep the socket heartbeat
        // tight so a dead connection is noticed within ~15s.
        heartbeatIntervalMs: 15_000,
      },
    });
  }
  return client;
}
