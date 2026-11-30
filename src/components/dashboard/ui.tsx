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
      className={`shrink-0 ${status === "running" ? "animate-spin [animation-duration:2s]" : ""}`}
    />
  );
}

export function StatusPill({ status, label }: { status: DisplayStatus; label?: string }) {
  const meta = STATUS_META[status];
  return (
    <span
      className="inline-flex h-5 items-center gap-1 rounded-[4px] px-1.5 text-[11px] font-medium whitespace-nowrap"
      style={{ color: meta.color, background: `color-mix(in oklab, ${meta.color} 12%, transparent)` }}
    >
      <StatusIcon status={status} size={11} />
      {label ?? meta.label}
    </span>
  );
}

export function StatusDot({ status, className = "" }: { status: DisplayStatus; className?: string }) {
  return <span aria-hidden className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${className}`} style={{ background: STATUS_META[status].color }} />;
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
        background: `oklch(0.3 0.05 ${hue})`,
        color: `oklch(0.9 0.05 ${hue})`,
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
    <Mono className="whitespace-nowrap text-muted">
      {from !== undefined ? `v${from}` : "—"}
      <span className="mx-1 text-faint">→</span>
      <span className="text-fg">{to !== undefined ? `v${to}` : "—"}</span>
    </Mono>
  );
}

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-1.5 flex items-center justify-between gap-2">
      <h4 className="text-[11px] font-medium text-faint">{children}</h4>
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
  ariaLabel,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "default" | "primary" | "ok" | "bad" | "ghost" | "sim";
  disabled?: boolean;
  title?: string;
  type?: "button" | "submit";
  ariaLabel?: string;
}) {
  const styles: Record<string, string> = {
    default: "border-line bg-raised text-fg hover:bg-hover",
    primary: "border-transparent bg-accent text-bg hover:brightness-110",
    ok: "border-ok/35 text-ok hover:bg-ok/10",
    bad: "border-bad/35 text-bad hover:bg-bad/10",
    ghost: "border-transparent text-muted hover:bg-hover hover:text-fg",
    sim: "border-sim/40 text-sim hover:bg-sim/10",
  };
  return (
    <button
      type={type}
      title={title}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-6 shrink-0 items-center gap-1.5 rounded-[5px] border px-2 text-[12px] font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-40 ${styles[variant]}`}
    >
      {children}
    </button>
  );
}

export function IconButton({
  label,
  onClick,
  children,
  pressed,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      className="grid h-7 w-7 shrink-0 place-items-center rounded-[5px] text-muted transition-colors hover:bg-hover hover:text-fg aria-pressed:bg-hover aria-pressed:text-fg"
    >
      {children}
    </button>
  );
}

export function PanelHeader({ title, meta, right }: { title: ReactNode; meta?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line px-3">
      <h2 className="text-[13px] font-medium whitespace-nowrap text-fg">{title}</h2>
      {meta && <span className="min-w-0 truncate font-mono text-[11px] text-faint">{meta}</span>}
      {right && <div className="ml-auto flex min-w-0 shrink-0 items-center gap-1.5">{right}</div>}
    </div>
  );
}

export function Panel({
  id,
  title,
  meta,
  right,
  children,
  className = "",
}: {
  id?: string;
  title: ReactNode;
  meta?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} aria-label={typeof title === "string" ? title : undefined} className={`flex h-full min-h-0 min-w-0 flex-col bg-panel ${className}`}>
      <PanelHeader title={title} meta={meta} right={right} />
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </section>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { id: T; label: ReactNode }[];
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-[6px] border border-line bg-bg p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={`h-5 rounded-[4px] px-1.5 text-[11.5px] whitespace-nowrap transition-colors ${value === o.id ? "bg-raised text-fg" : "text-muted hover:text-fg"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A verification test by its human-readable name, tinted by status. */
export function TestTag({ name, status, title }: { name: string; status: DisplayStatus; title?: string }) {
  return (
    <span title={title} className="inline-flex h-5 max-w-full items-center gap-1.5 rounded-[4px] border border-line bg-raised px-1.5 text-[11.5px] text-fg">
      <StatusDot status={status} />
      <span className="truncate">{name}</span>
    </span>
  );
}
