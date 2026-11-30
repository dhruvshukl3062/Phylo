"use client";

import { Check, Cpu, Keyboard, Mic } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { draftMessage } from "../../lib/capture/matcher";
import { CHANGE_TYPES, type ChangeType, type CommitDraft, type ComponentChange, type ProjectState, type SimulationResult } from "../../types";
import type { NodeIndex } from "./lib";
import { formatMinutes, nodeName, plural } from "./lib";
import { Button, Mono, TestTag, VersionChange } from "./ui";

export interface ConfirmedDraft {
  componentId: string;
  changeType: ChangeType;
  message: string;
  reason?: string;
}

const CHANGE_LABEL: Record<ChangeType, string> = {
  replaced: "Replaced",
  adjusted: "Adjusted",
  firmware: "Firmware changed",
  removed: "Removed",
  added: "Added",
};

/**
 * The only way a captured change becomes a commit. Every field the parser filled in
 * can be corrected here, and the impact shown is computed by the engine, not the parser.
 */
export function ConfirmCard({
  draft,
  state,
  index,
  actingName,
  busy,
  simulate,
  onPreview,
  onConfirm,
  onCancel,
  cancelLabel = "Cancel",
  onLater,
}: {
  draft: CommitDraft;
  state: ProjectState;
  index: NodeIndex;
  actingName?: string;
  busy: boolean;
  simulate: (changes: ComponentChange[]) => Promise<SimulationResult>;
  /** Node ids to highlight as hypothetical impact, or null when there is nothing to preview. */
  onPreview: (ids: string[] | null) => void;
  onConfirm: (confirmed: ConfirmedDraft) => void;
  onCancel: () => void;
  cancelLabel?: string;
  /** Hide the card for now without resolving the draft. Offered for drafts other people also see. */
  onLater?: () => void;
}) {
  const [componentId, setComponentId] = useState(draft.componentId ?? "");
  const [changeType, setChangeType] = useState<ChangeType>(draft.changeType);
  const [reason, setReason] = useState(draft.reason ?? "");
  const [impact, setImpact] = useState<SimulationResult | null>(null);
  const [impactError, setImpactError] = useState(false);
  const preview = useRef(onPreview);
  preview.current = onPreview;
  const run = useRef(simulate);
  run.current = simulate;

  const component = index.components.get(componentId);
  const message = draftMessage(changeType, component);

  // Recompute when the component changes and whenever project state moves underneath the draft.
  useEffect(() => {
    if (!componentId) {
      setImpact(null);
      preview.current(null);
      return;
    }
    let cancelled = false;
    // Never show the previous component's impact under the new one.
    setImpact(null);
    run.current([{ componentId, action: changeType }])
      .then((result) => {
        if (cancelled) return;
        setImpact(result);
        setImpactError(false);
        preview.current([...new Set([componentId, ...result.affectedComponentIds, ...result.affectedTestIds])]);
      })
      .catch(() => {
        if (cancelled) return;
        setImpact(null);
        setImpactError(true);
        preview.current([componentId]);
      });
    return () => {
      cancelled = true;
    };
    // The action does not change which nodes are affected.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [componentId, state.stateVersion]);

  useEffect(() => () => preview.current(null), []);

  // Escape puts the card away. For a shared telemetry draft that means "later", never a silent dismissal.
  const escape = onLater ?? onCancel;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && escape();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [escape]);

  const detected = draft.detected;
  // The headline states what the device reported, not that anything was verified.
  const reported = detected && component
    ? [
        detected.firmware && `firmware ${detected.firmware.from} → ${detected.firmware.to}`,
        detected.serial && `serial ${detected.serial.from} → ${detected.serial.to}`,
      ].filter(Boolean).join(", ")
    : "";

  const categories = useMemo(() => [...new Set(state.components.map((c) => c.category))], [state.components]);
  const SourceIcon = draft.source === "voice" ? Mic : draft.source === "firmware" || draft.source === "rig" ? Cpu : Keyboard;
  const origin =
    draft.source === "voice" ? "Heard" : draft.source === "firmware" ? "Reported by telemetry" : draft.source === "rig" ? "Reported by a rig" : "Typed";
  const unsure = !draft.componentId || draft.confidence < 0.6;
  const select = "h-7 min-w-0 rounded-[5px] border border-line bg-bg px-1.5 text-[12.5px] text-fg";

  return (
    <section
      aria-label="Confirm change"
      className="phylo-enter overflow-hidden rounded-[8px] border border-sim/40 bg-raised shadow-[0_16px_40px_rgba(0,0,0,0.5)]"
    >
      <header className="flex items-center gap-2 border-b border-line px-3 py-2">
        <SourceIcon size={13} className="shrink-0 text-voice" aria-hidden />
        <h3 className="min-w-0 flex-1 truncate text-[13px] font-medium">{reported ? `${component?.name} ${reported} reported. Confirm?` : message}</h3>
        <span className="shrink-0 rounded-[4px] border border-dashed border-sim/50 px-1.5 py-px font-mono text-[10px] tracking-wider text-sim uppercase">
          {detected ? "Pending" : "Draft"}
        </span>
      </header>

      <div className="flex flex-col gap-2.5 px-3 py-2.5">
        <p className="line-clamp-2 text-[12px] leading-relaxed text-muted">
          <span className="text-faint">{origin} · </span>&ldquo;{draft.transcript}&rdquo;
        </p>

        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto]">
          <label className="flex min-w-0 flex-col gap-1 text-[11px] text-faint">
            Component
            <select
              value={componentId}
              onChange={(e) => setComponentId(e.target.value)}
              aria-label="Component"
              // A telemetry draft belongs to the device that reported it.
              disabled={!!detected}
              className={`${select} ${componentId ? "" : "border-warn/60"} disabled:opacity-70`}
            >
              <option value="">Choose a component…</option>
              {categories.map((category) => (
                <optgroup key={category} label={category}>
                  {state.components.filter((c) => c.category === category).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="col-span-2 flex min-w-0 flex-col gap-1 text-[11px] text-faint sm:col-span-1">
            Change
            <select value={changeType} onChange={(e) => setChangeType(e.target.value as ChangeType)} aria-label="Change type" className={select}>
              {CHANGE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {CHANGE_LABEL[type]}
                </option>
              ))}
            </select>
          </label>
          <span className="row-start-1 col-start-2 flex h-7 items-center sm:col-start-3" title="The engine assigns the new version when the commit is recorded">
            {component ? <VersionChange from={component.version} to={component.version + 1} /> : <Mono className="text-faint">v— → v—</Mono>}
          </span>
        </div>

        {unsure && (
          <p className="text-[11.5px] text-warn">
            {componentId ? "Check the component. The description did not name it clearly." : "The description did not identify a component. Choose the one that changed."}
          </p>
        )}

        <label className="flex flex-col gap-1 text-[11px] text-faint">
          Reason
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-label="Reason"
            placeholder="Why was this changed? (optional)"
            className="h-7 rounded-[5px] border border-line bg-bg px-2 text-[12.5px] text-fg outline-none placeholder:text-faint focus:border-accent/60"
          />
        </label>

        <div className="rounded-[6px] border border-sim/25 bg-sim/[0.04] px-2.5 py-2" aria-live="polite">
          {!componentId ? (
            <p className="text-[11.5px] text-muted">Choose a component to see which verification this would invalidate.</p>
          ) : impactError ? (
            <p className="text-[11.5px] text-muted">Impact preview is unavailable. The engine still computes it when you confirm.</p>
          ) : !impact ? (
            <p className="text-[11.5px] text-muted">Computing impact…</p>
          ) : impact.affectedTestIds.length === 0 ? (
            <p className="text-[11.5px] text-muted">No verification depends on this component.</p>
          ) : (
            <>
              <p className="mb-1.5 text-[11.5px] text-muted">
                <span className="text-warn">{plural(impact.affectedTestIds.length, "test")} will go stale</span> · {formatMinutes(impact.estimatedRetestMinutes)} to retest
              </p>
              <div className="flex flex-wrap gap-1.5">
                {impact.affectedTestIds.map((id) => (
                  <TestTag key={id} name={nodeName(index, id)} status={index.tests.get(id)?.status ?? "pending"} title={id} />
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      <footer className="flex items-center gap-2 border-t border-line px-3 py-2">
        <p className="min-w-0 flex-1 truncate text-[11.5px] text-faint">Nothing is recorded until you confirm{actingName ? ` · as ${actingName}` : ""}</p>
        {onLater && (
          <Button variant="ghost" onClick={onLater}>
            Later
          </Button>
        )}
        <Button variant="ghost" disabled={busy} onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button
          variant="primary"
          disabled={busy || !component || (!impact && !impactError)}
          onClick={() => component && onConfirm({ componentId: component.id, changeType, message, ...(reason.trim() ? { reason: reason.trim() } : {}) })}
        >
          <Check size={11} aria-hidden /> Confirm
        </Button>
      </footer>
    </section>
  );
}
