import type { LabelColor, Priority } from "@/lib/kanban";

const button =
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60";

export const primaryButton = `${button} bg-[var(--secondary-purple)] text-white hover:brightness-110`;
export const secondaryButton = `${button} border border-[var(--stroke)] bg-white text-[var(--navy-dark)] hover:border-[var(--primary-blue)]`;
export const iconButton =
  "rounded-lg p-1.5 text-[var(--gray-text)] transition hover:bg-[var(--surface)] hover:text-[var(--primary-blue)] disabled:opacity-40";
export const input =
  "min-w-0 rounded-xl border border-[var(--stroke)] bg-white px-3 py-2 text-sm text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)] disabled:bg-[var(--surface)]";
export const fieldLabel = "flex flex-col gap-1.5 text-xs font-semibold text-[var(--gray-text)]";
export const panel =
  "rounded-2xl border border-[var(--stroke)] bg-white p-5 shadow-[0_2px_6px_rgba(3,33,71,0.06)]";
export const pageHeading = "font-display text-xl font-semibold text-[var(--navy-dark)]";
export const heading = "font-display text-base font-semibold text-[var(--navy-dark)]";
export const errorText = "text-sm font-semibold text-[var(--secondary-purple)]";

export const labelColors: Record<LabelColor, string> = {
  yellow: "bg-[var(--accent-yellow)] text-[var(--navy-dark)]",
  blue: "bg-[#176f99] text-white",
  purple: "bg-[var(--secondary-purple)] text-white",
  navy: "bg-[var(--navy-dark)] text-white",
  green: "bg-[#2f7d4f] text-white",
  red: "bg-[#b3372f] text-white",
};

export const priorityColors: Record<Priority, string> = {
  none: "",
  low: "text-[#176f99]",
  medium: "text-[#8a6500]",
  high: "text-[#b3372f]",
};
