"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Compass, LogOut, MessageCircle, Shield, Sparkles, UserRound, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Logo } from "@/components/ui/misc";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { signOut } from "@/features/auth/actions";
import { useMyProfile } from "@/features/profile/hooks";
import type { Profile } from "@/types/domain";
import { env } from "@/lib/env";

type NavItem = { href: string; label: string; icon: LucideIcon; badge?: number };

export function AppShell({
  initialProfile,
  unreadTotal = 0,
  banner,
  children,
}: {
  initialProfile: Profile | null;
  unreadTotal?: number;
  banner?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const { data: profile } = useMyProfile(initialProfile);

  const items: NavItem[] = [
    { href: "/chats", label: "Chats", icon: MessageCircle, badge: unreadTotal },
    { href: "/explore", label: "Explore", icon: Compass },
    { href: "/profile", label: "Profile", icon: UserRound },
  ];
  if (env.premiumEnabled) items.push({ href: "/premium", label: "Premium", icon: Sparkles });
  if (profile?.role === "admin") items.push({ href: "/admin", label: "Admin", icon: Shield });

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  // On phones an open chat takes the whole screen (no bottom bar).
  const inConversation = /^\/chats\/[^/]+/.test(pathname);

  return (
    <div className="flex h-dvh overflow-hidden bg-bg">
      {/* Desktop rail */}
      <nav aria-label="Main" className="hidden w-[76px] shrink-0 flex-col items-center border-r border-border bg-surface py-4 md:flex">
        <Link href="/chats" aria-label="Parley home" className="mb-6">
          <Logo className="[&>span:last-child]:hidden" />
        </Link>
        <ul className="flex flex-1 flex-col items-center gap-1.5">
          {items.map((item) => (
            <li key={item.href}>
              <RailLink item={item} active={isActive(item.href)} />
            </li>
          ))}
        </ul>
        <div className="flex flex-col items-center gap-2">
          <ThemeToggle />
          <form action={signOut}>
            <button
              type="submit"
              className="rounded-xl p-2.5 text-muted-fg transition-colors hover:bg-surface-2 hover:text-fg"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="size-5" />
            </button>
          </form>
          <Link href="/profile" aria-label="Your profile" className="mt-1">
            <Avatar name={profile?.display_name ?? "You"} src={profile?.avatar_url} size="sm" />
          </Link>
        </div>
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        {banner}
        <main className="min-h-0 flex-1">{children}</main>

        {/* Mobile tab bar */}
        {!inConversation ? (
          <nav
            aria-label="Main"
            className="flex shrink-0 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
          >
            {items.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium",
                    active ? "text-brand" : "text-muted-fg",
                  )}
                >
                  <item.icon className="size-5" aria-hidden="true" />
                  {item.label}
                  {item.badge ? (
                    <span className="absolute top-1 left-1/2 ml-1.5 min-w-4 rounded-full bg-brand px-1 text-center text-[10px] leading-4 text-brand-fg">
                      {item.badge > 99 ? "99+" : item.badge}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
        ) : null}
      </div>
    </div>
  );
}

function RailLink({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      title={item.label}
      className={cn(
        "group relative flex size-12 flex-col items-center justify-center rounded-2xl transition-colors",
        active ? "bg-brand-soft text-brand" : "text-muted-fg hover:bg-surface-2 hover:text-fg",
      )}
    >
      <item.icon className="size-5" aria-hidden="true" />
      <span className="sr-only">{item.label}</span>
      {item.badge ? (
        <span className="absolute -top-0.5 -right-0.5 min-w-5 rounded-full bg-brand px-1 text-center text-[10px] leading-5 font-semibold text-brand-fg ring-2 ring-surface">
          {item.badge > 99 ? "99+" : item.badge}
        </span>
      ) : null}
    </Link>
  );
}
