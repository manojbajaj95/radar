"use client";

import { LogOut } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/native-field";

export function SignInForm({ oauthQuery }: { oauthQuery?: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({
          email: String(form.get("email")).trim(),
          password: form.get("password"),
          oauth_query: oauthQuery,
        }),
      });
      if (response.ok) {
        if (oauthQuery) {
          const result = await response.json();
          if (result.redirect === true && typeof result.url === "string") {
            window.location.replace(result.url);
            return;
          }
          setError("Restart the MCP connection from your client.");
          setPending(false);
          return;
        }
        window.location.replace("/chat");
        return;
      }
      setError(response.status === 429 ? "Too many attempts. Try again in a minute." : "Check your email and password and try again.");
    } catch {
      setError("Could not reach Radar. Try again.");
    }
    setPending(false);
  }

  return (
    <form className="mt-6 space-y-4" method="post" action="/api/auth/sign-in/email" onSubmit={signIn} aria-busy={pending}>
      <div className="space-y-1.5">
        <label className="text-sm font-medium" htmlFor="account-email">Email</label>
        <Input id="account-email" name="email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required />
      </div>
      <div className="space-y-1.5">
        <label className="text-sm font-medium" htmlFor="account-password">Password</label>
        <Input id="account-password" name="password" type="password" autoComplete="current-password" required />
      </div>
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <Button className="min-h-11 w-full" type="submit" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}

export function SignOutButton() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  async function signOut() {
    setPending(true);
    setError(false);
    try {
      const response = await fetch("/api/auth/sign-out", { method: "POST" });
      if (response.ok) {
        window.location.replace("/sign-in");
        return;
      }
    } catch {
      // Keep the current page available so the user can retry.
    }
    setPending(false);
    setError(true);
  }

  return (
    <div className="relative">
      <Button type="button" variant="ghost" title="Sign out" className="size-11 px-0 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground md:w-full md:justify-start md:gap-2.5 md:px-2.5" onClick={signOut} disabled={pending}>
        <LogOut aria-hidden="true" />
        <span className="sr-only md:not-sr-only">{pending ? "Signing out…" : "Sign out"}</span>
      </Button>
      {error && <p className="absolute top-full right-0 z-20 w-max max-w-52 rounded-md border border-border bg-popover px-2.5 py-2 text-sm text-destructive md:static md:w-auto md:border-0 md:bg-transparent" role="alert">Could not sign out. Try again.</p>}
    </div>
  );
}
