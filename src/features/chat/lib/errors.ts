/**
 * Decide whether a failed send should be retried automatically.
 *
 * Retryable  – network failures (no Postgres error code), timeouts, 5xx,
 *              expired JWT (PGRST301/303) which the client refreshes.
 * Permanent  – the server understood and refused: RLS (42501, e.g. blocked),
 *              constraint / validation errors (22xxx, 23xxx), raised exceptions.
 *              Retrying these would never succeed, so the message is marked failed.
 */
export function isRetryableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return true;
  const { code, status } = error as { code?: string; status?: number };

  if (typeof status === "number" && status >= 500) return true;
  if (!code) return true;
  if (code === "PGRST301" || code === "PGRST303") return true;
  if (code === "57014" || code === "08006" || code === "08001") return true;
  if (code === "42501" || code.startsWith("22") || code.startsWith("23") || code === "P0001" || code === "P0002") return false;
  if (code.startsWith("PGRST")) return false;
  return true;
}

export function describeSendError(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  if (code === "42501") return "You can't message this person.";
  if (code?.startsWith("23") || code?.startsWith("22")) return "This message couldn't be sent.";
  const message = (error as { message?: string } | null)?.message;
  return message || "This message couldn't be sent.";
}
