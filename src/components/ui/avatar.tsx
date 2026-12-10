/* eslint-disable @next/next/no-img-element */
import { cn, initials } from "@/lib/utils";

const sizes = {
  xs: "size-7 text-[10px]",
  sm: "size-9 text-xs",
  md: "size-11 text-sm",
  lg: "size-16 text-lg",
  xl: "size-24 text-2xl",
} as const;

const dotSizes = {
  xs: "size-2",
  sm: "size-2.5",
  md: "size-3",
  lg: "size-3.5",
  xl: "size-4",
} as const;

// Deterministic pastel background per user so initials avatars are distinguishable.
const palette = [
  "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300",
  "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  "bg-rose-500/15 text-rose-600 dark:text-rose-300",
  "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  "bg-violet-500/15 text-violet-600 dark:text-violet-300",
];

function colorFor(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return palette[Math.abs(hash) % palette.length];
}

export function Avatar({
  name,
  src,
  size = "md",
  online,
  className,
}: {
  name: string;
  src?: string | null;
  size?: keyof typeof sizes;
  online?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("relative inline-flex shrink-0", className)}>
      {src ? (
        <img src={src} alt={name} className={cn("rounded-full object-cover bg-surface-2", sizes[size])} />
      ) : (
        <span
          aria-label={name}
          className={cn("inline-flex items-center justify-center rounded-full font-semibold", sizes[size], colorFor(name))}
        >
          {initials(name)}
        </span>
      )}
      {online ? (
        <span
          aria-label="Online"
          className={cn("absolute right-0 bottom-0 rounded-full bg-success ring-2 ring-surface", dotSizes[size])}
        />
      ) : null}
    </span>
  );
}
