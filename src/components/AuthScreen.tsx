"use client";

import { useMutation, useQuery } from "convex/react";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import { FormEvent, useState } from "react";
import { api } from "../../convex/_generated/api";

interface AuthScreenProps {
  onAuthenticated: (token: string) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const bootstrapStatus = useQuery(api.auth.getBootstrapStatus);
  const signIn = useMutation(api.auth.signIn);
  const bootstrapAdmin = useMutation(api.auth.bootstrapInitialAdmin);

  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const needsInitialAdmin = bootstrapStatus?.needsInitialAdmin === true;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      if (needsInitialAdmin) {
        const res = await bootstrapAdmin({
          username,
          displayName,
          password,
        });
        onAuthenticated(res.token);
      } else {
        const res = await signIn({
          username,
          password,
        });
        onAuthenticated(res.token);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to sign in. Try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-dvh flex flex-col items-center justify-center px-4 py-8 sm:py-12">
      <div className="motion-enter w-full max-w-md bg-white border border-[var(--border-subtle)] rounded-2xl overflow-hidden shadow-sm">
        {/* Brand Accent Bar: WMS Cobalt Blue + Finserv Orange */}
        <div className="h-1.5 w-full flex" aria-hidden="true">
          <div className="flex-1 bg-[var(--accent)]" />
          <div className="w-24 bg-[var(--loan-accent)]" />
        </div>

        <div className="p-6 sm:p-8">
          <div className="flex items-center gap-4 mb-6">
            <div className="w-16 h-16 rounded-xl bg-white border border-[var(--border-subtle)] p-1.5 shrink-0 flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/wms-finserv-logo.jpg"
                alt="WMS Finserv"
                width={56}
                height={56}
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--loan-ink)]">
                WMS Finserv • Internal Portal
              </p>
              <h1 className="text-xl font-semibold tracking-tight text-[var(--ink-primary)] mt-0.5">
                {needsInitialAdmin
                  ? "Create Company Admin Account"
                  : "Receipt Ledger Sign In"}
              </h1>
            </div>
          </div>

          <p className="text-sm text-[var(--ink-secondary)] mb-6">
            {needsInitialAdmin
              ? "First-time setup: create the initial company administrator account. Public registration is disabled after this step."
              : "Sign in with your WMS Finserv username and password to upload receipts and search payment history."}
          </p>

          {bootstrapStatus === undefined ? (
            <div className="space-y-4 animate-pulse" aria-busy="true">
              <div className="h-11 bg-[var(--bg-subtle)] rounded-lg" />
              <div className="h-11 bg-[var(--bg-subtle)] rounded-lg" />
              <div className="h-11 bg-[var(--bg-subtle)] rounded-lg" />
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {needsInitialAdmin && (
                <div>
                  <label
                    htmlFor="display-name"
                    className="block text-sm font-medium text-[var(--ink-primary)] mb-1.5"
                  >
                    Full name
                  </label>
                  <input
                    id="display-name"
                    name="displayName"
                    type="text"
                    autoComplete="name"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="field-input"
                    placeholder="WMS Finserve"
                    enterKeyHint="next"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="company-username"
                  className="block text-sm font-medium text-[var(--ink-primary)] mb-1.5"
                >
                  Username
                </label>
                <input
                  id="company-username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  minLength={3}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="field-input"
                  placeholder="wmsfinserve"
                  enterKeyHint="next"
                />
                <p className="field-error-msg">
                  Enter a valid company username (at least 3 characters).
                </p>
              </div>

              <div>
                <label
                  htmlFor="company-password"
                  className="block text-sm font-medium text-[var(--ink-primary)] mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="company-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={
                      needsInitialAdmin ? "new-password" : "current-password"
                    }
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="field-input pr-12"
                    enterKeyHint="done"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-pressed={showPassword}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-10 min-h-10 inline-flex items-center justify-center rounded-md text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                <p className="field-error-msg">
                  Password must be at least 6 characters.
                </p>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="motion-enter rounded-lg border border-red-200 bg-[var(--danger-bg)] px-3.5 py-2.5 text-sm text-[var(--danger)]"
                >
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="btn-tactile w-full min-h-11 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <LockKeyhole className="w-4 h-4" aria-hidden="true" />
                {submitting
                  ? needsInitialAdmin
                    ? "Creating Admin Account..."
                    : "Signing In..."
                  : needsInitialAdmin
                  ? "Create Admin & Enter Portal"
                  : "Sign In to Ledger"}
              </button>
            </form>
          )}

          <div className="mt-6 pt-4 border-t border-[var(--border-subtle)] text-xs text-[var(--ink-muted)] flex items-center justify-between gap-2">
            <span>Authorized WMS Finserv Staff Only</span>
            <span className="font-mono-tabular">Convex Cloud</span>
          </div>
        </div>
      </div>
    </main>
  );
}
