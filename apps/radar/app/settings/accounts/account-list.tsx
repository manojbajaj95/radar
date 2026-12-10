"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input, NativeSelect } from "@/components/ui/native-field";
import type { RadarAccount } from "@/lib/server/radar-accounts";

type AccountAction = { operation: "create" } | { operation: "set-password" | "delete"; account: RadarAccount };

const actionLabels = { create: "Add account", "set-password": "Set password", delete: "Delete account" };
const successMessages = { create: "Account added.", "set-password": "Password updated.", delete: "Account deleted." };

export function AccountList({ accounts, currentUserId, minPasswordLength, maxPasswordLength }: {
  accounts: RadarAccount[];
  currentUserId: string;
  minPasswordLength: number;
  maxPasswordLength: number;
}) {
  const router = useRouter();
  const [action, setAction] = useState<AccountAction | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const adminCount = accounts.filter((account) => account.role === "admin").length;

  function open(next: AccountAction) {
    setError("");
    setNotice("");
    setAction(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || pending) return;
    const fields = new FormData(event.currentTarget);
    setError("");
    setPending(true);
    try {
      const response = await fetch("/api/settings/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...Object.fromEntries(fields),
          operation: action.operation,
          id: "account" in action ? action.account.id : undefined,
        }),
      });
      const result = await response.json() as { error?: string; signInAgain?: boolean };
      if (!response.ok) {
        setError(result.error ?? "Radar could not save the account change. Try again.");
        return;
      }
      if (result.signInAgain) {
        window.location.assign("/sign-in");
        return;
      }
      setNotice(successMessages[action.operation]);
      setAction(null);
      router.refresh();
    } catch {
      setError("Radar could not save the account change. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-4xl tracking-tight sm:text-5xl">Accounts</h1>
          <p className="mt-3 text-sm text-muted-foreground">Manage who can sign in to Radar.</p>
        </div>
        <Button className="min-h-11 px-3" onClick={() => open({ operation: "create" })}>
          <Plus aria-hidden="true" /> Add account
        </Button>
      </header>
      <p role="status" className="mt-4 text-sm text-muted-foreground empty:mt-0">{notice}</p>
      <ul aria-label="Radar accounts" className="mt-5 divide-y divide-border rounded-xl border border-border bg-card">
        {accounts.map((account) => (
          <li key={account.id} className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_5rem_12rem] sm:items-center sm:gap-4 sm:px-5">
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <p className="font-medium">{account.name} {account.id === currentUserId && <span className="ml-1 text-xs font-normal text-muted-foreground">(you)</span>}</p>
              <p className="mt-0.5 text-sm text-muted-foreground">{account.email}</p>
            </div>
            <Badge variant={account.role === "admin" ? "secondary" : "outline"} className="justify-self-start">
              {account.role === "admin" ? "Admin" : "User"}
            </Badge>
            <div className="flex flex-wrap items-center gap-1 sm:justify-end">
              <Button variant="ghost" className="min-h-11" aria-label={`Set password for ${account.email}`} onClick={() => open({ operation: "set-password", account })}>
                Set password
              </Button>
              {account.role === "admin" && adminCount === 1 ? (
                <span className="min-w-20 text-center text-xs text-muted-foreground">Last Admin</span>
              ) : (
                <Button variant="ghost" className="min-h-11 min-w-20 text-destructive" aria-label={`Delete ${account.email}`} onClick={() => open({ operation: "delete", account })}>
                  Delete
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {action && (
        <Dialog open onOpenChange={(open) => { if (!open && !pending) setAction(null); }}>
          <DialogContent closeLabel="Close account dialog" className="radar-dialog max-w-md p-5 sm:p-6">
            <DialogTitle className="pr-10 font-heading text-2xl">{actionLabels[action.operation]}</DialogTitle>
            <DialogDescription className="mt-2 text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
              {action.operation === "create" && "Admins can manage accounts. Users can access the shared Radar workspace."}
              {action.operation === "set-password" && <>Set a new password for <strong>{action.account.email}</strong>. This signs the account out of all browsers.</>}
              {action.operation === "delete" && <>Delete <strong>{action.account.email}</strong>? Their access to Radar will end immediately.</>}
            </DialogDescription>
            <form className="mt-5 space-y-4" onSubmit={submit}>
              {action.operation === "create" && (
                <>
                  <label className="block space-y-1.5 text-sm font-medium">
                    <span>Name</span>
                    <Input name="name" autoComplete="off" required maxLength={120} />
                  </label>
                  <label className="block space-y-1.5 text-sm font-medium">
                    <span>Email</span>
                    <Input name="email" type="email" autoComplete="off" required maxLength={254} />
                  </label>
                  <label className="block space-y-1.5 text-sm font-medium">
                    <span>Role</span>
                    <NativeSelect name="role" defaultValue="user">
                      <option value="user">User</option>
                      <option value="admin">Admin</option>
                    </NativeSelect>
                  </label>
                </>
              )}
              {action.operation !== "delete" && (
                <label className="block space-y-1.5 text-sm font-medium">
                  <span>{action.operation === "create" ? "Password" : "New password"}</span>
                  <Input name="password" type="password" autoComplete="new-password" required minLength={minPasswordLength} maxLength={maxPasswordLength} aria-describedby="account-password-hint" />
                  <span id="account-password-hint" className="block text-xs font-normal text-muted-foreground">Use at least {minPasswordLength} characters.</span>
                </label>
              )}
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => setAction(null)}>Cancel</Button>
                <Button type="submit" variant={action.operation === "delete" ? "destructive" : "default"} className="min-h-11" disabled={pending}>
                  {pending ? "Saving…" : actionLabels[action.operation]}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
