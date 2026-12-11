"use client";

import type { UserProfile } from "./types";

interface UserProfileButtonProps {
  user: UserProfile;
  onClick: () => void;
  compact?: boolean;
}

export default function UserProfileButton({ user, onClick, compact = false }: UserProfileButtonProps) {
  const initials = user.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toLocaleUpperCase())
    .join("");

  return (
    <button
      type="button"
      title={`Open profile for ${user.name}`}
      aria-label={`Open user profile for ${user.name}`}
      onClick={onClick}
      className={`inline-flex min-w-0 items-center gap-2.5 rounded-xl border border-border bg-surface px-2.5 py-2 text-left text-foreground transition hover:border-accent/35 hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
        compact ? "justify-center" : "w-full"
      }`}
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent/10 text-[10px] font-semibold text-accent">
        {initials || "U"}
      </span>
      {!compact && (
        <span className="min-w-0">
          <span className="block truncate text-xs font-medium">{user.name}</span>
          <span className="mt-0.5 block truncate text-[10px] text-muted">{user.email}</span>
        </span>
      )}
    </button>
  );
}
