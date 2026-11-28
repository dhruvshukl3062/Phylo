"use client";

// TEMPORARY stand-in for Developer 3's DependencyGraph. It lays nodes out in
// columns so highlight and selection wiring can be demoed; it draws no edges
// and does not compete with the real React Flow graph.
import type { VisualizationProps } from "../visualization";
import { STATUS_META } from "../ui";

export function DependencyGraphPlaceholder({ state, highlightedNodeIds = [], selectedNodeId, onNodeSelect }: VisualizationProps) {
  const highlighted = new Set(highlightedNodeIds);
  const categories = [...new Set(state.components.map((c) => c.category))];
  const staleUpstream = new Set(
    state.tests.filter((t) => t.status !== "valid").flatMap((t) => Object.keys(t.verifiedVersions).filter((id) => state.components.find((c) => c.id === id)?.version !== t.verifiedVersions[id])),
  );

  return (
    <div className="flex h-full flex-col">
      <div className="grid min-h-0 flex-1 auto-cols-[minmax(168px,1fr)] grid-flow-col gap-4 overflow-auto px-4 pt-12 pb-4">
        {categories.map((cat) => (
          <div key={cat} className="flex flex-col gap-2">
            <div className="text-[10.5px] tracking-wide text-faint uppercase">{cat}</div>
            {state.components
              .filter((c) => c.category === cat)
              .map((c) => {
                const hi = highlighted.has(c.id);
                const sel = selectedNodeId === c.id;
                const dot = staleUpstream.has(c.id) ? "var(--color-warn)" : "var(--color-ok)";
                return (
                  <button
                    key={c.id}
                    onClick={() => onNodeSelect?.(c.id)}
                    className={`rounded-[8px] border px-3 py-2 text-left transition-all duration-500 ${
                      sel
                        ? "border-fg/50 bg-hover"
                        : hi
                          ? "border-warn/70 bg-warn/[0.07] shadow-[0_0_24px_-6px_var(--color-warn)]"
                          : "border-line bg-panel hover:border-faint"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: dot }} />
                      <span className="truncate text-[12.5px] text-fg">{c.name}</span>
                    </span>
                    <span className={`mt-0.5 block truncate pl-3.5 font-mono text-[11px] ${hi ? "text-warn" : "text-faint"}`}>
                      {c.id} · v{c.version}
                    </span>
                  </button>
                );
              })}
          </div>
        ))}
        <div className="flex flex-col items-start gap-2">
          <div className="text-[10.5px] tracking-wide text-faint uppercase">Verification</div>
          {state.tests.map((t) => {
            const color = STATUS_META[t.status].color;
            const hi = highlighted.has(t.id);
            return (
              <button
                key={t.id}
                title={t.name}
                onClick={() => onNodeSelect?.(t.id)}
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[11.5px] transition-all duration-500 ${selectedNodeId === t.id ? "bg-hover" : "bg-panel"} ${
                  hi ? "shadow-[0_0_18px_-4px_var(--color-warn)]" : ""
                }`}
                style={{ color, borderColor: `color-mix(in oklab, ${color} 55%, transparent)` }}
              >
                {t.id}
              </button>
            );
          })}
        </div>
      </div>
      <div className="shrink-0 border-t border-dashed border-line px-4 py-1.5 text-[11px] text-faint">
        Layout placeholder. Developer 3&apos;s DependencyGraph replaces this with edges and animated propagation.
      </div>
    </div>
  );
}
