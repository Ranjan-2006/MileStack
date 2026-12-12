"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";

import { loginWithEmail, signInWithGoogle } from "@/app/actions/auth";
import { GoogleIcon } from "@/components/auth/google-icon";
import { RoleMismatchNotice } from "@/components/auth/role-mismatch-notice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import type { UserRole } from "@/lib/types";

const ROLES = [
  { value: "client", label: "Client", hint: "I hire and fund milestones" },
  { value: "freelancer", label: "Freelancer", hint: "I deliver code & design work" },
] as const;

function OAuthSubmitButton({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="outline" className="w-full" disabled={pending}>
      {pending ? "Connecting…" : children}
    </Button>
  );
}

export function LoginForm({
  role: initialRole,
  next = "",
  urlError,
}: {
  role: UserRole;
  next?: string;
  urlError?: string;
}) {
  const [role, setRole] = useState<UserRole>(initialRole);
  const [state, formAction, isPending] = useActionState(loginWithEmail, {
    error: null,
    message: null,
    roleMismatch: null,
  });
  const signupParams = new URLSearchParams({ role });
  if (next) signupParams.set("next", next);

  const error = urlError ?? state.error;

  return (
    <div className="space-y-5">
      {error && (
        <Alert variant="destructive">
          <AlertTitle>Sign-in failed</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {state.roleMismatch && (
        <RoleMismatchNotice
          actualRole={state.roleMismatch.actualRole}
          requestedRole={state.roleMismatch.requestedRole}
        />
      )}

      <form action={formAction} className="space-y-4">
        <input type="hidden" name="next" value={next} />
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-primary">Sign in as</legend>
          <div className="grid grid-cols-2 gap-2">
            {ROLES.map((item) => (
              <label
                key={item.value}
                className="cursor-pointer rounded-md border border-input bg-card px-3 py-2 text-sm transition-colors hover:border-primary/40 has-[:checked]:border-accent has-[:checked]:bg-accent/15"
              >
                <input
                  type="radio"
                  name="role"
                  value={item.value}
                  checked={role === item.value}
                  onChange={() => setRole(item.value)}
                  className="sr-only"
                />
                <span className="block font-medium text-foreground">{item.label}</span>
                <span className="block text-xs text-muted-foreground">{item.hint}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            required
          />
        </div>
        <Button type="submit" className="w-full" disabled={isPending}>
          {isPending ? "Signing in…" : "Sign in"}
        </Button>
      </form>

      <div className="relative">
        <Separator />
        <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-card px-2 text-xs text-muted-foreground">
          or
        </span>
      </div>

      <form action={signInWithGoogle}>
        <input type="hidden" name="next" value={next} />
        <input type="hidden" name="role" value={role} />
        <input type="hidden" name="intent" value="login" />
        <OAuthSubmitButton>
          <GoogleIcon className="h-4 w-4" /> Continue with Google
        </OAuthSubmitButton>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        New to MileStack?{" "}
        <Link
          href={`/auth/signup?${signupParams.toString()}`}
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          Create a {role} account
        </Link>
      </p>
    </div>
  );
}
