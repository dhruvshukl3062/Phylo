"use client";

import { Box, Crosshair, GitFork, Link2, Plus, Upload } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useMemo, useState, type FormEvent } from "react";
import { conflictingComponents, getPropagation, latestCommit } from "../visualization/graph-model";
import type { VisualizationProps } from "../visualization/interaction";
import { usePropagationTimeline } from "../visualization/use-propagation";
import { Button, IconButton } from "../dashboard/ui";
import type { EngineeringCommit } from "../../types";
import { actionStyle, Field, fieldStyle, formError, formText } from "./forms";
import type { LocalProject, ModelPart, ProjectEdit, ProjectModel } from "./project";
import type { EditTarget } from "./ProjectEditor";

const ImportedModel = dynamic(() => import("./ImportedModel").then((module) => module.ImportedModel), {
  ssr: false,
  loading: () => <div role="status" className="grid h-full place-items-center text-xs text-muted">Loading model viewer…</div>,
});

type PanelProps = VisualizationProps & {
  project: LocalProject;
  commit?: EngineeringCommit;
  onEdit: (target: EditTarget) => void;
  edit: (change: ProjectEdit) => Promise<void>;
};

export function LocalModelPanel(props: PanelProps) {
  const { project, state, selectedNodeId, onNodeSelect, onEdit } = props;
  if (project.model) return <ModelParts key={project.model.assetId} model={project.model} {...props} />;

  return (
    <div className="flex min-h-full flex-col bg-bg">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-panel px-3 py-2">
        <h3 className="text-xs font-medium">Tracked parts</h3>
        <Button onClick={() => onEdit({ section: "model" })}><Upload size={13} /> Attach GLB</Button>
      </div>
      {state.components.length ? (
        <div className="grid content-start gap-2 p-3 sm:grid-cols-2">
          {state.components.map((part) => (
            <button type="button" key={part.id} aria-pressed={part.id === selectedNodeId} onClick={() => onNodeSelect?.(part.id)}
              className="flex min-w-0 items-center gap-2.5 rounded-md border border-line bg-panel px-3 py-2.5 text-left hover:bg-raised aria-pressed:border-accent">
              <Box size={15} className="shrink-0 text-muted" />
              <span className="min-w-0 flex-1"><span className="block truncate">{part.name}</span><span className="block truncate text-xs text-muted">{part.category}</span></span>
              <span className="font-mono text-xs text-muted">v{part.version}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="grid grow place-items-center px-5 py-8">
          <div className="grid max-w-[310px] justify-items-start gap-3">
            <div className="grid size-10 place-items-center rounded-lg border border-line bg-panel text-accent"><GitFork size={19} /></div>
            <h3 className="text-base font-semibold">Add your first part</h3>
            <p className="text-xs leading-relaxed text-muted">Start with a part you want to track. Then add a test and connect the parts it depends on.</p>
            <button type="button" className={actionStyle} onClick={() => onEdit({ section: "part" })}><Plus size={14} /> Add tracked part</button>
          </div>
        </div>
      )}
    </div>
  );
}

function ModelParts({ model, state, selectedNodeId, onNodeSelect, highlightedNodeIds, onEdit, edit, commit: shownCommit }: PanelProps & { model: ProjectModel }) {
  const [activeIndex, setActiveIndex] = useState<number>();
  const [hoverIndex, setHoverIndex] = useState<number>();
  const [unavailable, setUnavailable] = useState("");
  const [reset, setReset] = useState(0);
  const { bindings } = model;
  const active = model.parts.find((part) => part.index === activeIndex);
  const graphPart = selectedNodeId && bindings[activeIndex ?? -1] !== selectedNodeId
    ? model.parts.find((part) => bindings[part.index] === selectedNodeId)
    : undefined;
  const inspected = graphPart || active;
  const tooltip = model.parts.find((part) => part.index === hoverIndex);
  const components = useMemo(() => new Map(state.components.map((part) => [part.id, part])), [state.components]);
  const commit = useMemo(() => shownCommit ?? latestCommit(state), [shownCommit, state]);
  const propagation = useMemo(() => getPropagation(state.dependencies, commit), [state.dependencies, commit]);
  const { phase } = usePropagationTimeline(state, commit, propagation.lastStage);
  const conflicts = useMemo(() => conflictingComponents(state.testRuns), [state.testRuns]);
  const signals = useMemo(() => {
    const result = new Map<number, { label: string; color: string }>();
    const hypothetical = new Set(highlightedNodeIds);
    for (const part of model.parts) {
      const id = bindings[part.index];
      if (!id) continue;
      if (conflicts.has(id)) result.set(part.index, { label: "Verification conflict", color: "#fb626e" });
      else if (hypothetical.has(id)) result.set(part.index, { label: "What-if impact", color: "#a688ff" });
      else if (propagation.modified.has(id)) result.set(part.index, { label: "Modified", color: "#559fff" });
      else if ((propagation.nodeStages.get(id) ?? Infinity) <= phase) result.set(part.index, { label: "Downstream impact", color: "#f0ae53" });
    }
    return result;
  }, [bindings, conflicts, highlightedNodeIds, model.parts, phase, propagation]);

  const tones = useMemo(() => {
    const result = new Map<number, string>();
    for (const part of model.parts) {
      const tone = signals.get(part.index)?.color;
      if (tone) result.set(part.index, tone);
      else if (part.index === inspected?.index || part.index === hoverIndex || (selectedNodeId && bindings[part.index] === selectedNodeId)) {
        result.set(part.index, "#82d2f0");
      }
    }
    return result;
  }, [bindings, hoverIndex, inspected?.index, model.parts, selectedNodeId, signals]);

  const selectPart = useCallback((index: number) => {
    setActiveIndex(index);
    const id = bindings[index];
    if (id !== selectedNodeId && (id || selectedNodeId)) onNodeSelect?.(id || selectedNodeId!);
  }, [bindings, onNodeSelect, selectedNodeId]);

  return (
    <div className={`flex flex-col bg-bg lg:h-full ${unavailable ? "" : "min-h-[330px]"}`}>
      <div className="flex items-center gap-2 border-b border-line bg-panel px-3 py-1">
        <Box size={14} className="shrink-0 text-muted" />
        <h3 className="min-w-0 flex-1 truncate text-xs font-medium" title={model.fileName}>{model.fileName}</h3>
        {!unavailable && <IconButton label="Reset model camera" onClick={() => setReset((value) => value + 1)}><Crosshair size={15} /></IconButton>}
      </div>
      {unavailable ? <p role="status" className="border-b border-line px-3 py-2 text-xs text-muted">{unavailable}</p> : (
        <div role="region" aria-label="Imported 3D view" className="relative min-h-[155px] flex-1 bg-[#111722]">
          <ImportedModel assetId={model.assetId} tones={tones} reset={reset} onSelect={selectPart} onHover={setHoverIndex} onUnavailable={setUnavailable} />
          {tooltip ? (
            <p className="pointer-events-none absolute bottom-2 left-2 max-w-[85%] truncate rounded-md border border-line bg-bg/90 px-2 py-1 text-xs">
              {tooltip.name} {components.get(bindings[tooltip.index]) && `· v${components.get(bindings[tooltip.index])!.version}`}
            </p>
          ) : <p className="pointer-events-none absolute bottom-2 left-2 text-[10px] text-muted">Drag to orbit · Scroll to zoom</p>}
        </div>
      )}
      <div className="grid shrink-0 gap-px border-t border-line bg-line md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <section aria-label="Model parts list" className="min-w-0 bg-panel p-2">
          <h4 className="mb-1.5 px-1 text-xs font-medium">Model parts <span className="ml-1 font-mono text-faint">{model.parts.length}</span></h4>
          <ul className={`overflow-y-auto ${unavailable ? "max-h-64" : "max-h-[94px]"}`}>
            {model.parts.map((part) => {
              const tracked = components.get(bindings[part.index]);
              const signal = signals.get(part.index);
              return <li key={part.index}>
                <button type="button" onClick={() => selectPart(part.index)} aria-pressed={inspected?.index === part.index}
                  className="flex w-full min-w-0 items-center gap-1.5 rounded px-1 py-1 text-left text-xs hover:bg-hover aria-pressed:bg-raised">
                  <span className="size-1.5 shrink-0 rounded-full" style={{ background: signal?.color ?? "var(--color-faint)" }} />
                  <span className="min-w-0 flex-1 truncate" title={part.name}>{part.name}</span>
                  <span className="shrink-0 max-w-[50%] truncate font-mono text-[10px] text-muted">#{part.index}{tracked ? ` · v${tracked.version}` : ""}</span>
                  {signal && <span className="sr-only">{signal.label}</span>}
                </button>
              </li>;
            })}
          </ul>
        </section>
        <section aria-label="Model part mapping" className="min-w-0 bg-panel p-2.5">
          {inspected ? <PartMapping key={`${inspected.index}:${bindings[inspected.index] ?? ""}`}
            part={inspected} model={model} components={state.components} onEdit={onEdit} edit={edit}
            onLinked={(id) => { if (id !== selectedNodeId && (id || selectedNodeId)) onNodeSelect?.(id || selectedNodeId!); }} />
            : <p className="text-xs leading-relaxed text-muted">Select a model part to link it to a tracked part. Each linked part can participate in dependencies, commits and verification.</p>}
        </section>
      </div>
    </div>
  );
}

function PartMapping({ part, model, components, edit, onEdit, onLinked }: {
  part: ModelPart;
  model: ProjectModel;
  components: PanelProps["state"]["components"];
  edit: PanelProps["edit"];
  onEdit: PanelProps["onEdit"];
  onLinked: (id?: string) => void;
}) {
  const [value, setValue] = useState(model.bindings[part.index] ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const componentId = formText(new FormData(event.currentTarget), "component");
    setBusy(true);
    setError("");
    try {
      await edit({ type: "bind-part", assetId: model.assetId, index: part.index, componentId: componentId || undefined });
      onLinked(componentId || undefined);
    } catch (error) {
      setError(formError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void save(event)} className="grid gap-2">
      <h4 className="truncate text-xs font-medium" title={part.name}>{part.name} <span className="font-mono text-faint">#{part.index}</span></h4>
      <Field label="Linked tracked part">
        <select className={`${fieldStyle} mt-0.5 py-1 text-xs`} name="component" value={value} onChange={(event) => setValue(event.target.value)} disabled={busy}>
          <option value="">Unlinked</option>
          {components.map((component) => <option key={component.id} value={component.id}>{component.name} · v{component.version}</option>)}
        </select>
      </Field>
      {error && <p role="alert" className="text-xs text-bad">{error}</p>}
      <div className="flex flex-wrap gap-1.5">
        <Button type="submit" disabled={busy || value === (model.bindings[part.index] ?? "")}><Link2 size={12} /> Save link</Button>
        <Button disabled={busy} onClick={() => onEdit({ section: "part", assetId: model.assetId, index: part.index, name: part.name })}><Plus size={12} /> Create tracked part</Button>
      </div>
    </form>
  );
}
