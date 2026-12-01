"use client";

import { useEffect, useState } from "react";
import { Icon } from "./ui/icons";

/** Light by default; dark is saved per browser and applied before paint (see layout). */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  const flip = () => {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("kedge:theme", next ? "dark" : "light");
    } catch {}
    window.dispatchEvent(new Event("kedge:theme"));
    setDark(next);
  };
  return (
    <button
      type="button"
      onClick={flip}
      aria-label={dark ? "Use light mode" : "Use dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
      className={`grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full bg-surface text-ink/70 shadow-[0_2px_2px_rgba(0,0,0,0.04)] ring-1 ring-inset ring-ink/[0.06] transition-colors hover:text-ink ${className}`}
    >
      <Icon name={dark ? "sun" : "moon"} size={18} />
    </button>
  );
}

/** True while dark mode is on (charts recolour on toggle). */
export function useDark() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const read = () => setDark(document.documentElement.classList.contains("dark"));
    read();
    window.addEventListener("kedge:theme", read);
    return () => window.removeEventListener("kedge:theme", read);
  }, []);
  return dark;
}
