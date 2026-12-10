/**
 * Client-side image validation. Buckets enforce the same limits server-side
 * (see the storage migration), so this is for fast, friendly feedback.
 */
export const AVATAR_RULES = {
  maxBytes: 2 * 1024 * 1024,
  types: ["image/jpeg", "image/png", "image/webp"],
} as const;

export const CHAT_IMAGE_RULES = {
  maxBytes: 5 * 1024 * 1024,
  types: ["image/jpeg", "image/png", "image/webp", "image/gif"],
} as const;

type Rules = { maxBytes: number; types: readonly string[] };

export function validateImageFile(file: File, rules: Rules): string | null {
  if (!rules.types.includes(file.type)) {
    const names = rules.types.map((t) => t.replace("image/", "").toUpperCase()).join(", ");
    return `Unsupported file type. Use ${names}.`;
  }
  if (file.size > rules.maxBytes) {
    return `Image is too large (${formatBytes(file.size)}). Max ${formatBytes(rules.maxBytes)}.`;
  }
  return null;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, "")} MB`;
}

export function extensionFor(file: File): string {
  const map: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
  return map[file.type] ?? "bin";
}

export const BIO_MAX = 140;
export const NAME_MAX = 50;
