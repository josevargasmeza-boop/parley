import type { ReactNode } from "react";
import { CheckCheck, WifiOff, ShieldCheck, Zap } from "lucide-react";
import { Logo } from "@/components/ui/misc";
import { ThemeToggle } from "@/components/ui/theme-toggle";

const features = [
  { icon: Zap, title: "Real-time by default", text: "Messages, typing indicators and read receipts over Supabase Realtime." },
  { icon: WifiOff, title: "Works on bad networks", text: "Offline queue, automatic reconnect with backoff, no duplicates." },
  { icon: CheckCheck, title: "Delivery you can trust", text: "Sending → sent → delivered → read, with optimistic updates." },
  { icon: ShieldCheck, title: "Private by design", text: "Row Level Security: you only ever see your own conversations." },
];

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-[#13122b] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-60"
          style={{
            background:
              "radial-gradient(60% 50% at 20% 10%, rgba(99,102,241,.55), transparent 70%), radial-gradient(50% 40% at 90% 90%, rgba(236,72,153,.35), transparent 70%)",
          }}
        />
        <div className="relative">
          <Logo className="text-white [&_span:last-child]:text-white" />
        </div>
        <div className="relative max-w-md">
          <h2 className="text-4xl leading-tight font-semibold tracking-tight">Conversations that keep up — even when the network doesn&apos;t.</h2>
          <ul className="mt-10 space-y-5">
            {features.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span>
                  <span className="block font-medium">{title}</span>
                  <span className="block text-sm text-white/70">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-white/50">Portfolio demo · all people and messages are fictional.</p>
      </aside>

      <main className="relative flex flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between lg:justify-end">
          <Logo className="lg:hidden" />
          <ThemeToggle />
        </div>
        <div className="flex flex-1 items-center justify-center py-8">
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </main>
    </div>
  );
}
