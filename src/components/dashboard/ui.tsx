"use client";

import { AlertTriangle, CheckCircle2, CircleDashed, Loader2, RotateCcw, XCircle } from "lucide-react";
import type { ReactNode } from "react";

import type { Engineer, TestRunStatus, VerificationStatus } from "../../types";
import { avatarHue, initials } from "./lib";

export type DisplayStatus = VerificationStatus | "running" | "conflict";

export const STATUS_META: Record<DisplayStatus, { label: string; color: string; Icon: typeof CheckCircle2 }> = {
  valid: { label: "Valid", color: "var(--color-ok)", Icon: CheckCircle2 },
  stale: { label: "Stale", color: "var(--color-warn)", Icon: RotateCcw },
  failed: { label: "Failed", color: "var(--color-bad)", Icon: XCircle },
  pending: { label: "Not verified", color: "var(--color-idle)", Icon: CircleDashed },
  running: { label: "Running", color: "var(--color-run)", Icon: Loader2 },
  conflict: { label: "Conflict", color: "var(--color-bad)", Icon: AlertTriangle },
};

export function runStatusToDisplay(s: TestRunStatus): DisplayStatus {
  return s === "passed" ? "valid" : s;
}

export function StatusIcon({ status, size = 14 }: { status: DisplayStatus; size?: number }) {
  const { Icon, color, label } = STATUS_META[status];
  return (
    <Icon
      aria-label={label}
      size={size}
      strokeWidth={2}
      style={{ color }}
      className={status === "running" ? "animate-spin [animation-duration:2s]" : undefined}
    />
  );
}

export function StatusPill({ status }: { status: DisplayStatus }) {
  const { label, color } = STATUS_META[status];
  return (
    <span
      className="inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-px text-[11px] font-medium"
      style={{ color, borderColor: `color-mix(in oklab, ${color} 35%, transparent)` }}
    >
      <StatusIcon status={status} size={11} />
      {label}
    </span>
  );
}

export function Avatar({ engineer, size = 22 }: { engineer: Pick<Engineer, "id" | "name">; size?: number }) {
  const hue = avatarHue(engineer.id);
  return (
    <span
      title={engineer.name}
      className="inline-grid shrink-0 place-items-center rounded-full font-semibold"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.42,
        background: `oklch(0.32 0.07 ${hue})`,
        color: `oklch(0.9 0.06 ${hue})`,
      }}
    >
      {initials(engineer.name)}
    </span>
  );
}

export function Mono({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`font-mono text-[11.5px] ${className}`}>{children}</span>;
}

export function VersionChange({ from, to }: { from?: number; to?: number }) {
  return (
    <Mono className="text-muted">
      {from !== undefined ? `v${from}` : "—"}
      <span className="mx-1 text-faint">→</span>
      <span className="text-fg">{to !== undefined ? `v${to}` : "—"}</span>
    </Mono>
  );
}

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-center justify-between px-3 pt-3 pb-1.5">
      <h3 className="text-[11px] font-medium tracking-wide text-muted uppercase">{children}</h3>
      {right}
    </div>
  );
}

export function EmptyState({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      {icon && <div className="text-faint">{icon}</div>}
      <p className="text-[13px] font-medium text-fg">{title}</p>
      {children && <div className="max-w-xs text-[12px] leading-relaxed text-muted">{children}</div>}
    </div>
  );
}

export function Button({
  children,
  onClick,
  variant = "default",
  disabled,
  title,
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "default" | "primary" | "ok" | "bad" | "ghost";
  disabled?: boolean;
  title?: string;
  type?: "button" | "submit";
}) {
  const styles: Record<string, string> = {
    default: "border-line bg-raised text-fg hover:bg-hover",
    primary: "border-transparent bg-fg text-bg hover:opacity-90",
    ok: "border-[color-mix(in_oklab,var(--color-ok)_40%,transparent)] text-ok hover:bg-[color-mix(in_oklab,var(--color-ok)_12%,transparent)]",
    bad: "border-[color-mix(in_oklab,var(--color-bad)_40%,transparent)] text-bad hover:bg-[color-mix(in_oklab,var(--color-bad)_12%,transparent)]",
    ghost: "border-transparent text-muted hover:bg-hover hover:text-fg",
  };
  return (
    <button
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-6 items-center gap-1.5 rounded-[5px] border px-2 text-[12px] font-medium transition-colors disabled:pointer-events-none disabled:opacity-40 ${styles[variant]}`}
    >
      {children}
    </button>
  );
}

export function Panel({
  id,
  title,
  meta,
  right,
  children,
  className = "",
  flash = false,
}: {
  id?: string;
  title: ReactNode;
  meta?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  flash?: boolean;
}) {
  return (
    <section
      id={id}
      className={`flex h-full min-h-0 min-w-0 flex-col bg-panel transition-shadow duration-700 ${flash ? "shadow-[inset_0_0_0_1px_var(--color-run)]" : ""} ${className}`}
    >
      <div className="flex h-11 shrink-0 items-center gap-2.5 border-b border-line px-4">
        <h2 className="text-[13.5px] font-medium whitespace-nowrap">{title}</h2>
        {meta && <span className="truncate font-mono text-[11.5px] text-faint">{meta}</span>}
        {right && <div className="ml-auto flex shrink-0 items-center gap-1">{right}</div>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </section>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-[6px] border border-line bg-bg/60 p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          className={`h-6 rounded-[4px] px-2 text-[12px] whitespace-nowrap transition-colors ${value === o.id ? "bg-hover text-fg" : "text-muted hover:text-fg"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function TestChip({ id, status, running }: { id: string; status: DisplayStatus; running?: boolean }) {
  const { color } = STATUS_META[status];
  return (
    <span
      className="inline-flex items-center gap-1 rounded-[5px] border px-1.5 py-px font-mono text-[11px]"
      style={{ color, borderColor: `color-mix(in oklab, ${color} 45%, transparent)` }}
    >
      {id}
      {running && <span className="text-run">· running</span>}
    </span>
  );
}
