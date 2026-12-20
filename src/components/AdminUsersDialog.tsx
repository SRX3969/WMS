"use client";

import { useMutation, useQuery } from "convex/react";
import { Loader2, UserPlus, X } from "lucide-react";
import { FormEvent, useEffect, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import { Id } from "../../convex/_generated/dataModel";
import {
  closeDialogAnimated,
  useDialogLightDismiss,
} from "@/lib/dialogLightDismiss";

interface AdminUsersDialogProps {
  open: boolean;
  token: string;
  currentUserId: Id<"users">;
  onClose: () => void;
}

export function AdminUsersDialog({
  open,
  token,
  currentUserId,
  onClose,
}: AdminUsersDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const users = useQuery(
    api.auth.listCompanyUsers,
    open ? { token } : "skip"
  );
  const collectionTypes = useQuery(
    api.collectionOptions.listCollectionTypesAdmin,
    open ? { token } : "skip"
  );
  const createUser = useMutation(api.auth.createCompanyUser);
  const toggleActive = useMutation(api.auth.toggleUserActive);
  const addCollectionType = useMutation(
    api.collectionOptions.addCollectionType
  );
  const toggleCollectionType = useMutation(
    api.collectionOptions.toggleCollectionTypeActive
  );

  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"staff" | "admin">("staff");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [collectionTypeInput, setCollectionTypeInput] = useState("");
  const [addingCollectionType, setAddingCollectionType] = useState(false);
  const [collectionTypeError, setCollectionTypeError] = useState<string | null>(
    null
  );

  useDialogLightDismiss(dialogRef, open, onClose);

  useEffect(() => {
    dialogRef.current?.setAttribute("closedby", "any");
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      void closeDialogAnimated(dialog);
    }
  }, [open]);

  async function handleCreateUser(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await createUser({
        token,
        username,
        displayName,
        password,
        role,
      });
      setUsername("");
      setDisplayName("");
      setPassword("");
      setRole("staff");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not create user."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddCollectionType(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCollectionTypeError(null);
    setAddingCollectionType(true);
    try {
      await addCollectionType({
        token,
        name: collectionTypeInput,
      });
      setCollectionTypeInput("");
    } catch (err) {
      setCollectionTypeError(
        err instanceof Error ? err.message : "Could not add collection type."
      );
    } finally {
      setAddingCollectionType(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="admin-users-title"
      className="w-[min(95vw,680px)] max-h-[90dvh] overflow-y-auto"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between px-4 sm:px-6 py-4 bg-white border-b border-[var(--border-subtle)]">
        <div>
          <h1
            id="admin-users-title"
            className="text-base sm:text-lg font-bold text-[var(--ink-primary)]"
          >
            WMS Finserv Team Accounts
          </h1>
          <p className="text-xs text-[var(--ink-muted)]">
            Manage staff logins. Public registration is disabled.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void closeDialogAnimated(dialogRef.current)}
          aria-label="Close user management"
          className="btn-tactile min-w-10 min-h-10 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div className="p-4 sm:p-6 space-y-6">
        <form
          onSubmit={handleCreateUser}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3"
        >
          <h2 className="text-sm font-bold text-[var(--ink-primary)] flex items-center gap-2">
            <UserPlus
              className="w-4 h-4 text-[var(--accent)]"
              aria-hidden="true"
            />
            Add Company Staff Login
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="new-user-display"
                className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
              >
                Full Name *
              </label>
              <input
                id="new-user-display"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="field-input"
                placeholder="Staff Full Name"
              />
            </div>

            <div>
              <label
                htmlFor="new-user-username"
                className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
              >
                Username *
              </label>
              <input
                id="new-user-username"
                type="text"
                required
                minLength={3}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="field-input"
                placeholder="staff01"
              />
            </div>

            <div>
              <label
                htmlFor="new-user-password"
                className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
              >
                Temporary Password *
              </label>
              <input
                id="new-user-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="field-input"
                placeholder="Min 6 characters"
              />
            </div>

            <div>
              <label
                htmlFor="new-user-role"
                className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
              >
                Role
              </label>
              <select
                id="new-user-role"
                value={role}
                onChange={(e) =>
                  setRole(e.target.value === "admin" ? "admin" : "staff")
                }
                className="field-input"
              >
                <option value="staff">Staff (Upload & View)</option>
                <option value="admin">Admin (Full Access)</option>
              </select>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger)]"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="px-4 min-h-10 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {submitting && (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              )}
              Create Account
            </button>
          </div>
        </form>

        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)] mb-2">
            Active &amp; Disabled Accounts
          </h2>
          {users === undefined ? (
            <div className="h-24 rounded-xl bg-[var(--bg-subtle)] animate-pulse" />
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-white">
              {users.map((u) => (
                <li
                  key={u._id}
                  className="px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                      {u.displayName}{" "}
                      <span className="font-mono-tabular text-xs font-normal text-[var(--ink-muted)]">
                        @{u.username}
                      </span>
                    </p>
                    <p className="text-xs text-[var(--ink-muted)] capitalize">
                      {u.role} • {u.active ? "Active" : "Disabled"}
                    </p>
                  </div>
                  {u._id !== currentUserId && (
                    <button
                      type="button"
                      onClick={() =>
                        void toggleActive({
                          token,
                          userId: u._id,
                          active: !u.active,
                        })
                      }
                      className={`px-3 min-h-9 rounded-md border text-xs font-semibold cursor-pointer ${
                        u.active
                          ? "border-red-200 text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                          : "border-blue-200 text-[var(--accent-ink)] hover:bg-[var(--accent-soft)]"
                      }`}
                    >
                      {u.active ? "Disable" : "Enable"}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Collection Type Dropdown Options */}
        <div className="pt-4 border-t border-[var(--border-subtle)] space-y-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--ink-primary)]">
              Select Collection Type Options
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              Manage the clickable dropdown options shown under &ldquo;Select Collection Type&rdquo; on the Upload Receipt screen.
            </p>
          </div>

          <form onSubmit={handleAddCollectionType} className="flex flex-col sm:flex-row gap-2">
            <label htmlFor="new-collection-type" className="visually-hidden">
              Collection Type Option
            </label>
            <input
              id="new-collection-type"
              type="text"
              required
              minLength={2}
              value={collectionTypeInput}
              onChange={(e) => setCollectionTypeInput(e.target.value)}
              className="field-input flex-1"
              placeholder="e.g. EMI / FORECLOSURE / SETTLEMENT"
            />
            <button
              type="submit"
              disabled={addingCollectionType}
              className="px-4 min-h-11 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              {addingCollectionType && (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              )}
              Add Type
            </button>
          </form>

          {collectionTypeError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger)]"
            >
              {collectionTypeError}
            </div>
          )}

          {collectionTypes && collectionTypes.length > 0 && (
            <ul className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-white">
              {collectionTypes.map((ct) => (
                <li
                  key={ct._id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3"
                >
                  <span className="text-sm font-medium text-[var(--ink-primary)] truncate">
                    {ct.name}{" "}
                    <span className="text-xs text-[var(--ink-muted)]">
                      ({ct.active ? "Active" : "Hidden"})
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void toggleCollectionType({
                        token,
                        collectionTypeId: ct._id,
                        active: !ct.active,
                      })
                    }
                    className={`px-3 min-h-8 rounded-md border text-xs font-semibold cursor-pointer ${
                      ct.active
                        ? "border-red-200 text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                        : "border-blue-200 text-[var(--accent-ink)] hover:bg-[var(--accent-soft)]"
                    }`}
                  >
                    {ct.active ? "Hide" : "Activate"}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </dialog>
  );
}
