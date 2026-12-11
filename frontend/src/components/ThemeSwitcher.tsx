"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "./ThemeProvider";

export default function ThemeSwitcher() {
  const { theme, toggleTheme } = useTheme();
  const reduceMotion = useReducedMotion();
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={`Switch to ${isDark ? "Warm Gradient Cream" : "Obsidian Dark"}`}
      title={`Theme: ${isDark ? "Obsidian Dark" : "Warm Gradient Cream"}`}
      onClick={toggleTheme}
      className="cream-button-glass cream-round-button inline-flex items-center gap-2 rounded-full border border-border bg-surface px-2 py-1.5 text-xs font-medium text-foreground shadow-sm transition-colors hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
    >
      <span className="relative flex h-7 w-[3.55rem] items-center rounded-full border border-border bg-background px-1">
        <motion.span
          aria-hidden="true"
          className="absolute left-1 top-0.5 size-6 rounded-full bg-accent/15 shadow-sm"
          animate={{ x: isDark ? 26 : 0 }}
          transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 480, damping: 32 }}
        />
        <Sun
          size={14}
          aria-hidden="true"
          className={`relative z-10 ml-1 transition-colors ${isDark ? "text-muted" : "text-accent"}`}
        />
        <Moon
          size={14}
          aria-hidden="true"
          className={`relative z-10 ml-auto mr-1 transition-colors ${isDark ? "text-accent-secondary" : "text-muted"}`}
        />
      </span>
      <span className="hidden sm:inline">{isDark ? "Obsidian" : "Cream"}</span>
    </button>
  );
}
