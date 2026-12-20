"use client";

import { useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "../../convex/_generated/api";
import { AuthScreen } from "@/components/AuthScreen";
import { ReceiptLedgerApp } from "@/components/ReceiptLedgerApp";

const TOKEN_STORAGE_KEY = "wms_company_session_token";

export default function HomePage() {
  const [token, setToken] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    setToken(saved);
    setHydrated(true);
  }, []);

  const currentUser = useQuery(
    api.auth.getCurrentUser,
    hydrated ? { token: token ?? undefined } : "skip"
  );
  const signOutMutation = useMutation(api.auth.signOut);

  function handleAuthenticated(newToken: string) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, newToken);
    setToken(newToken);
  }

  async function handleSignOut() {
    const oldToken = token;
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    if (oldToken) {
      try {
        await signOutMutation({ token: oldToken });
      } catch {
        // Ignore if session already expired
      }
    }
  }

  if (!hydrated || (token && currentUser === undefined)) {
    return (
      <main className="min-h-dvh flex items-center justify-center px-4">
        <div className="w-full max-w-sm bg-white border border-[var(--border-subtle)] rounded-2xl p-6 space-y-3 animate-pulse">
          <div className="h-5 w-40 bg-[var(--bg-subtle)] rounded" />
          <div className="h-4 w-64 bg-[var(--bg-subtle)] rounded" />
          <div className="h-10 w-full bg-[var(--bg-subtle)] rounded-lg" />
        </div>
      </main>
    );
  }

  if (!token || !currentUser) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  return (
    <ReceiptLedgerApp
      token={token}
      user={currentUser}
      onSignOut={handleSignOut}
    />
  );
}
