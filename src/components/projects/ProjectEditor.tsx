"use client";

import { Box, FlaskConical, GitFork, Link2, Plus, Trash2, Upload, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { actionStyle, Field, fieldStyle, formError, formText, GlbField, primaryStyle } from "./forms";
import type { LocalProject, ProjectEdit, ProjectModel } from "./project";

const tabs = [
  { id: "part", name: "Parts", Icon: Box },
  { id: "test", name: "Tests", Icon: FlaskConical },
  { id: "dependency", name: "Dependencies", Icon: GitFork },
  { id: "model", name: "3D model", Icon: Upload },
] as const;

export type EditTarget =
  | { section: typeof tabs[number]["id"] }
  | { section: "part"; assetId: string; index: number; name: string };

export function ProjectEditor({ project, target, edit, attach, onClose, onCreated }: {
  project: LocalProject;
  target: EditTarget;
  edit: (change: ProjectEdit) => Promise<void>;
  attach: (model: ProjectModel, file: File, expectedVersion: number) => Promise<void>;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const { state, model } = project;
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [section, setSection] = useState(target.section);
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const mapping = "assetId" in target ? target : undefined;
  const nodes = [...state.components, ...state.tests];
  const nodeNames = new Map(nodes.map((node) => [node.id, node.name]));
  const running = state.testRuns.some((run) => run.status === "running");

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function perform(work: () => Promise<void>, message: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
      setNotice(message);
    } catch (error) {
      setError(formError(error));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const name = formText(values, "name");
    const description = formText(values, "description");
    void perform(async () => {
      if (section === "part") {
        const details = { name, description, category: formText(values, "category") };
        const id = crypto.randomUUID();
        await edit(mapping ? { type: "bind-part", assetId: mapping.assetId, index: mapping.index, componentId: id, create: details }
          : { type: "add-part", id, details });
        if (mapping) { onCreated(id); dialog.current?.close(); }
      } else if (section === "test") {
        await edit({ type: "add-test", id: crypto.randomUUID(), details: { name, description, durationMinutes: Number(formText(values, "duration")) } });
      } else if (section === "dependency") {
        await edit({ type: "add-dependency", edge: { source, target: formText(values, "target") } });
      } else {
        const file = values.get("glb");
        if (!(file instanceof File) || (model && !confirmed)) return;
        const { prepareModel } = await import("./load-model");
        await attach(await prepareModel(file), file, state.stateVersion);
        setConfirmed(false);
      }
      form.reset();
      setSource("");
    }, { part: "Tracked part added.", test: "Verification test added.", dependency: "Dependency added.", model: "3D model saved." }[section]);
  }

  return (
    <dialog ref={dialog} aria-labelledby={titleId} onClose={onClose}
      onCancel={(event) => { if (busy) event.preventDefault(); }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(34rem,calc(100%-2rem))] overflow-y-auto rounded-xl border border-line bg-panel text-fg shadow-2xl backdrop:bg-black/65">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3.5">
        <div>
          <h2 id={titleId} className="font-semibold">{mapping ? "Track model part" : "Edit project"}</h2>
          <p className="mt-0.5 text-xs text-muted">{project.name} · Saved in this browser</p>
        </div>
        <button type="button" className={actionStyle} onClick={() => dialog.current?.close()} disabled={busy} aria-label="Close project editor"><X size={14} /></button>
      </div>
      {!mapping && <div role="group" aria-label="Project editor sections" className="flex flex-wrap gap-1.5 border-b border-line p-2 sm:px-4">
        {tabs.map(({ id, name, Icon }) => (
          <button key={id} type="button" aria-pressed={section === id} disabled={busy}
            onClick={() => { setSection(id); setError(""); setNotice(""); setConfirmed(false); }}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-muted hover:bg-hover aria-pressed:bg-raised aria-pressed:text-fg">
            <Icon size={13} /> {name}
          </button>
        ))}
      </div>}
      <form key={section} onSubmit={submit} className="grid gap-3.5 p-4">
        {section === "part" && <>
          {mapping && <p className="text-xs text-muted">This will create a tracked component linked to {mapping.name}.</p>}
          <Field label="Part name"><input className={fieldStyle} name="name" maxLength={100} defaultValue={mapping?.name.slice(0, 100)} required disabled={busy} /></Field>
          <Field label="Category"><input className={fieldStyle} name="category" maxLength={60} placeholder="e.g. Actuation, Electronics, Subsystem" required disabled={busy} /></Field>
        </>}
        {section === "test" && <>
          <Field label="Test name"><input className={fieldStyle} name="name" maxLength={100} required disabled={busy} /></Field>
          <Field label="Duration (minutes)"><input className={fieldStyle} name="duration" type="number" min="0.1" step="any" required disabled={busy} /></Field>
          <p className="text-xs text-muted">Use Dependencies to link the parts this test verifies.</p>
        </>}
        {(section === "part" || section === "test") && <Field label="Description (optional)"><textarea className={fieldStyle} name="description" rows={2} maxLength={500} disabled={busy} /></Field>}
        {section === "dependency" && <>
          <p className="text-xs text-muted">Changes to an upstream part can invalidate downstream verification.</p>
          {running && <p role="status" className="text-xs text-warn">Complete all running tests before editing dependencies.</p>}
          {nodes.length < 2 && <p className="text-xs text-muted">Add an upstream part and another part or test to connect them.</p>}
          <Field label="Upstream part">
            <select className={fieldStyle} name="source" value={source} onChange={(event) => setSource(event.target.value)} required disabled={busy || running}>
              <option value="">Choose a part</option>
              {state.components.map((part) => <option key={part.id} value={part.id}>{part.name}</option>)}
            </select>
          </Field>
          <Field label="Downstream part or test">
            <select key={source} className={fieldStyle} name="target" defaultValue="" required disabled={busy || running || !source}>
              <option value="">Choose a downstream node</option>
              {nodes.filter((node) => node.id !== source).map((node) => <option key={node.id} value={node.id}>{node.name} ({("version" in node) ? "part" : "test"})</option>)}
            </select>
          </Field>
        </>}
        {section === "model" && <>
          {model && <p className="text-xs text-muted">Current file <span className="break-all text-fg">{model.fileName}</span></p>}
          <GlbField disabled={busy} />
          {model && <label className="flex items-start gap-2 text-xs text-muted">
            <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} disabled={busy} required className="mt-0.5 accent-accent" />
            Replace this model and clear its part links. Tracked parts, dependencies and history are retained.
          </label>}
        </>}
        {error && <p role="alert" className="text-xs text-bad">{error}</p>}
        {notice && <p role="status" className="text-xs text-ok">{notice}</p>}
        <div className="flex justify-end">
          <button type="submit" className={primaryStyle}
            disabled={busy || (section === "dependency" && (running || !source)) || (section === "model" && !!model && !confirmed)}>
            {section === "model" ? <Upload size={13} /> : section === "dependency" ? <Link2 size={14} /> : <Plus size={14} />}
            {busy ? "Saving…" : { part: mapping ? "Create and link part" : "Add part", test: "Add test", dependency: "Add dependency", model: model ? "Replace model" : "Attach model" }[section]}
          </button>
        </div>
      </form>
      {section === "dependency" && state.dependencies.length > 0 && (
        <div className="border-t border-line px-4 py-3">
          <h3 className="mb-2 text-xs font-semibold">Current dependencies</h3>
          <ul className="divide-y divide-line">
            {state.dependencies.map((edge) => {
              const label = `${nodeNames.get(edge.source)} → ${nodeNames.get(edge.target)}`;
              return <li key={JSON.stringify(edge)} className="flex items-center justify-between gap-3 py-1.5 text-xs">
                <span className="min-w-0 break-words">{label}</span>
                <button type="button" aria-label={`Remove ${label}`} disabled={busy || running}
                  className="rounded-md p-1.5 text-muted hover:bg-hover hover:text-bad disabled:opacity-40"
                  onClick={() => void perform(() => edit({ type: "remove-dependency", edge }), "Dependency removed.")}>
                  <Trash2 size={14} />
                </button>
              </li>;
            })}
          </ul>
        </div>
      )}
    </dialog>
  );
}
