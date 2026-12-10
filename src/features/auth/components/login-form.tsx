"use client";

import { useActionState, useRef } from "react";
import Link from "next/link";
import { KeyRound, ShieldCheck, Users } from "lucide-react";
import { signIn, type AuthFormState } from "@/features/auth/actions";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { DEMO_ACCOUNTS, DEMO_PASSWORD, type DemoAccountKey } from "@/lib/demo";

const demoIcons: Record<DemoAccountKey, typeof KeyRound> = { user: KeyRound, friend: Users, admin: ShieldCheck };

export function LoginForm({ next, initialError }: { next?: string; initialError?: string }) {
  const [state, formAction, pending] = useActionState<AuthFormState, FormData>(signIn, undefined);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  function fillDemo(key: DemoAccountKey) {
    if (!emailRef.current || !passwordRef.current) return;
    emailRef.current.value = DEMO_ACCOUNTS[key].email;
    passwordRef.current.value = DEMO_PASSWORD;
    formRef.current?.requestSubmit();
  }

  const error = state?.error ?? initialError;

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
      <p className="mt-1 text-sm text-muted-fg">Sign in to continue your conversations.</p>

      <section aria-labelledby="demo-title" className="mt-6 rounded-2xl border border-brand/25 bg-brand-soft/60 p-4">
        <h2 id="demo-title" className="text-sm font-semibold text-fg">
          Try the live demo — no sign-up needed
        </h2>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 font-mono text-xs text-muted-fg">
          <dt>Email</dt>
          <dd className="text-fg select-all">{DEMO_ACCOUNTS.user.email}</dd>
          <dt>Password</dt>
          <dd className="text-fg select-all">{DEMO_PASSWORD}</dd>
        </dl>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {(Object.keys(DEMO_ACCOUNTS) as DemoAccountKey[]).map((key) => {
            const Icon = demoIcons[key];
            return (
              <Button key={key} variant="outline" size="sm" className="h-auto flex-col py-2 text-xs" onClick={() => fillDemo(key)} disabled={pending}>
                <Icon className="size-4 text-brand" aria-hidden="true" />
                {DEMO_ACCOUNTS[key].label}
              </Button>
            );
          })}
        </div>
        <p className="mt-2.5 text-[11px] leading-relaxed text-muted-fg">
          Tip: sign in as <strong className="text-fg">Demo user</strong> here and as <strong className="text-fg">Second user</strong> in a
          private window to watch messages, typing and read receipts arrive live.
        </p>
      </section>

      <form ref={formRef} action={formAction} className="mt-6 space-y-4" noValidate>
        <input type="hidden" name="next" value={next ?? ""} />
        <Field label="Email" htmlFor="email">
          <Input ref={emailRef} id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com" required />
        </Field>
        <Field label="Password" htmlFor="password">
          <Input ref={passwordRef} id="password" name="password" type="password" autoComplete="current-password" required />
        </Field>
        {error ? (
          <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}
        <Button type="submit" className="w-full" size="lg" loading={pending}>
          Sign in
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted-fg">
        New here?{" "}
        <Link href="/signup" className="font-medium text-brand hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}
