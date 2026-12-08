"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";

export function ConsentForm({ oauthQuery }: { oauthQuery: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function decide(accept: boolean) {
    setError("");
    setPending(true);
    try {
      const response = await fetch("/api/auth/oauth2/consent", {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ accept, oauth_query: oauthQuery }),
      });
      if (response.ok) {
        const result = await response.json();
        if (result.redirect === true && typeof result.url === "string") {
          window.location.replace(result.url);
          return;
        }
      }
    } catch {
      // The client can restart the request if Radar is unreachable.
    }
    setError("Could not complete the request. Try again or restart the connection from your MCP client.");
    setPending(false);
  }

  return (
    <div className="mt-6 space-y-3">
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => decide(true)} disabled={pending}>Allow access</Button>
        <Button type="button" variant="outline" onClick={() => decide(false)} disabled={pending}>Deny</Button>
      </div>
    </div>
  );
}
