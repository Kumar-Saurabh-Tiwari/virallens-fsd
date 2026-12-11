"use client";

import { useEffect, useState, type FormEvent, type MouseEvent as ReactMouseEvent } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { LoaderCircle, Save, X } from "lucide-react";
import type { PreferredTheme, UserProfile } from "./types";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";

interface UserProfileModalProps {
  user: UserProfile;
  onClose: () => void;
  onSave: (user: UserProfile) => void;
}

export default function UserProfileModal({ user, onClose, onSave }: UserProfileModalProps) {
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState(user.role);
  const [organization, setOrganization] = useState(user.organization);
  const [bio, setBio] = useState(user.bio);
  const [preferredTheme, setPreferredTheme] = useState<PreferredTheme>(user.preferredTheme);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape" && !busy) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [busy, onClose]);

  async function saveProfile(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/profile`, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          role: role.trim(),
          organization: organization.trim(),
          bio: bio.trim(),
          preferredTheme,
        }),
      });
      const payload: unknown = await response.json();
      const updatedUser = readUser(payload);
      if (!response.ok) {
        throw new Error(readError(payload, response.status));
      }
      if (updatedUser === undefined) {
        throw new Error("The server returned an invalid profile response.");
      }
      onSave(updatedUser);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Could not save your profile.");
    } finally {
      setBusy(false);
    }
  }

  return typeof document === "undefined"
    ? null
    : createPortal(
        <AnimatePresence>
          <motion.div
            className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-stone-950/50 p-4 backdrop-blur-sm sm:p-6"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={(event: ReactMouseEvent<HTMLDivElement>) => {
              if (event.target === event.currentTarget && !busy) onClose();
            }}
          >
            <motion.section
              role="dialog"
              aria-modal="true"
              aria-labelledby="profile-modal-title"
              initial={reduceMotion ? false : { opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.99 }}
              transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 270, damping: 28 }}
              className="surface-glass relative my-auto w-full max-w-xl overflow-hidden rounded-3xl text-foreground"
            >
              <header className="flex items-start justify-between gap-4 border-b border-border px-5 py-5 sm:px-7">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-accent">Your account</p>
                  <h2 id="profile-modal-title" className="mt-1 text-xl font-semibold">User Profile</h2>
                  <p className="mt-1 text-xs text-muted">Personalize how DocuLens appears and describes you.</p>
                </div>
                <button
                  type="button"
                  aria-label="Close user profile"
                  disabled={busy}
                  onClick={onClose}
                  className="grid size-9 shrink-0 place-items-center rounded-xl border border-border bg-surface-raised text-muted transition hover:text-foreground disabled:opacity-50"
                >
                  <X size={15} aria-hidden="true" />
                </button>
              </header>
              <form className="space-y-4 p-5 sm:p-7" onSubmit={(event) => void saveProfile(event)}>
                <div className="rounded-xl border border-border bg-surface-raised px-4 py-3">
                  <p className="text-[10px] font-medium uppercase tracking-wide text-muted">Email</p>
                  <p className="mt-1 break-all text-sm font-medium">{user.email}</p>
                </div>
                <label className="block space-y-1.5 text-xs font-medium">
                  Full Name
                  <input
                    autoComplete="name"
                    className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none transition focus:border-accent/50"
                    maxLength={100}
                    minLength={2}
                    required
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block space-y-1.5 text-xs font-medium">
                    Role / Title
                    <input
                      className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none transition focus:border-accent/50"
                      maxLength={80}
                      minLength={1}
                      required
                      value={role}
                      onChange={(event) => setRole(event.target.value)}
                    />
                  </label>
                  <label className="block space-y-1.5 text-xs font-medium">
                    Organization
                    <input
                      className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none transition focus:border-accent/50"
                      maxLength={120}
                      value={organization}
                      onChange={(event) => setOrganization(event.target.value)}
                    />
                  </label>
                </div>
                <label className="block space-y-1.5 text-xs font-medium">
                  Short Bio
                  <textarea
                    className="min-h-24 w-full resize-y rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm leading-5 outline-none transition focus:border-accent/50"
                    maxLength={240}
                    value={bio}
                    onChange={(event) => setBio(event.target.value)}
                  />
                  <span className="block text-right text-[10px] font-normal text-muted">{bio.length}/240</span>
                </label>
                <label className="block space-y-1.5 text-xs font-medium">
                  Default Theme
                  <select
                    className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none transition focus:border-accent/50"
                    value={preferredTheme}
                    onChange={(event) =>
                      setPreferredTheme(event.target.value === "dark" ? "dark" : "cream")
                    }
                  >
                    <option value="cream">Gradient Cream</option>
                    <option value="dark">Obsidian Dark</option>
                  </select>
                </label>
                {error !== null && (
                  <p role="alert" className="rounded-xl border border-rose-400/20 bg-rose-400/5 px-3.5 py-2.5 text-xs text-rose-200">
                    {error}
                  </p>
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onClose}
                    className="cream-button-glass rounded-xl border border-border bg-surface px-4 py-2.5 text-xs font-medium transition hover:bg-surface-raised disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy || name.trim().length < 2}
                    className="cream-button-primary inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-xs font-semibold text-white transition hover:brightness-95 disabled:cursor-wait disabled:opacity-50"
                  >
                    {busy ? <LoaderCircle size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Save size={14} aria-hidden="true" />}
                    {busy ? "Saving..." : "Save Profile"}
                  </button>
                </div>
              </form>
            </motion.section>
          </motion.div>
        </AnimatePresence>,
        document.body,
      );
}

function readUser(value: unknown): UserProfile | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value) || !("user" in value)) {
    return undefined;
  }
  const user = value.user;
  if (typeof user !== "object" || user === null || Array.isArray(user)) {
    return undefined;
  }
  const record = user as Record<string, unknown>;
  if (
    typeof record.id !== "string" ||
    typeof record.email !== "string" ||
    typeof record.name !== "string" ||
    typeof record.role !== "string" ||
    typeof record.organization !== "string" ||
    typeof record.bio !== "string" ||
    (record.preferredTheme !== "cream" && record.preferredTheme !== "dark")
  ) {
    return undefined;
  }
  return {
    id: record.id,
    email: record.email,
    name: record.name,
    role: record.role,
    organization: record.organization,
    bio: record.bio,
    preferredTheme: record.preferredTheme,
  };
}

function readError(value: unknown, status: number): string {
  if (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    "error" in value &&
    typeof value.error === "string"
  ) {
    return value.error;
  }
  return `Profile update failed (${status}). Please try again.`;
}
