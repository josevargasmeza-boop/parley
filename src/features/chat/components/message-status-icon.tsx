import { AlertCircle, Check, CheckCheck, Clock3 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MessageStatus } from "@/types/domain";

const labels: Record<MessageStatus, string> = {
  sending: "Sending",
  failed: "Not sent",
  sent: "Sent",
  delivered: "Delivered",
  read: "Read",
};

/** `onBrand` = rendered on top of my (brand-coloured) bubble, where the read tick needs more contrast. */
export function MessageStatusIcon({ status, className, onBrand = false }: { status: MessageStatus; className?: string; onBrand?: boolean }) {
  const common = cn("size-3.5 shrink-0", className);
  const icon =
    status === "sending" ? (
      <Clock3 className={common} />
    ) : status === "failed" ? (
      <AlertCircle className={cn(common, "text-danger")} />
    ) : status === "sent" ? (
      <Check className={common} />
    ) : (
      <CheckCheck className={cn(common, status === "read" && (onBrand ? "stroke-[2.75] text-cyan-200" : "text-sky-500"))} />
    );

  return (
    <span role="img" aria-label={labels[status]} title={labels[status]} data-status={status} className="inline-flex">
      {icon}
    </span>
  );
}
