"use client";

import { ArrowLeft, ArrowRight, Box, LayoutGrid } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { PhyloMark } from "../dashboard/Shell";
import { Field, fieldStyle, formError, formText, GlbField, primaryStyle } from "./forms";
import { blankProject } from "./project";
import { ProjectMenu } from "./ProjectMenu";
import { saveNewProject } from "./store";

const options = [
  { value: "blank", label: "Start blank", icon: LayoutGrid, description: "Add parts, dependencies and verification tests as you go." },
  { value: "import", label: "Import a 3D model", icon: Box, description: "Load a GLB assembly and link its geometry to tracked parts." },
] as const;

export function NewProject() {
  const router = useRouter();
  const [mode, setMode] = useState<"blank" | "import">("blank");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    const form = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const project = blankProject(crypto.randomUUID(), formText(form, "name"), formText(form, "engineer"));
      const asset = mode === "import" ? form.get("glb") : null;
      if (asset instanceof File) {
        const { prepareModel } = await import("./load-model");
        project.model = await prepareModel(asset);
      }
      await saveNewProject(project, asset instanceof File ? asset : undefined);
      router.push(`/projects/${project.id}`);
    } catch (error) {
      setError(formError(error));
      setBusy(false);
    }
  }

  return (
    <>
      <header className="flex h-12 items-center gap-3 border-b border-line bg-bg px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight"><PhyloMark /> Phylo</Link>
        <ProjectMenu onNew />
      </header>
      <main className="mx-auto max-w-[640px] px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
        <Link href="/" className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-fg"><ArrowLeft size={13} /> Competition Robot</Link>
        <h1 className="mt-5 text-[28px] font-semibold tracking-tight">New project</h1>
        <p className="mt-1.5 text-[13px] text-muted">Set up a workspace to track your parts and their verification history.</p>

        <form onSubmit={(event) => void create(event)} className="mt-6 grid gap-5 rounded-xl border border-line bg-panel p-4 sm:p-6">
          <fieldset disabled={busy}>
            <legend className="mb-2 text-xs font-medium text-muted">Starting point</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {options.map(({ value, label, icon: Icon, description }) => (
                <button key={value} type="button" aria-pressed={mode === value} aria-label={label} aria-describedby={`mode-${value}-description`}
                  onClick={() => { setMode(value); setError(""); }}
                  className="flex min-h-27 cursor-pointer gap-2.5 rounded-lg border border-line bg-bg px-3 py-3 text-left hover:bg-raised aria-pressed:border-accent/70 aria-pressed:bg-accent/8">
                  <span className="grid size-7 shrink-0 place-items-center rounded-md border border-line bg-panel text-accent"><Icon size={15} /></span>
                  <span>
                    <span className="block font-medium text-fg">{label}</span>
                    <span id={`mode-${value}-description`} className="mt-1 block text-xs leading-relaxed text-muted">{description}</span>
                  </span>
                </button>
              ))}
            </div>
          </fieldset>
          <Field label="Project name"><input name="name" maxLength={100} placeholder="e.g. Conveyor assembly" required disabled={busy} className={fieldStyle} /></Field>
          <Field label="Engineer name (optional)"><input name="engineer" maxLength={100} placeholder="Local engineer" disabled={busy} className={fieldStyle} /></Field>
          {mode === "import" && <GlbField disabled={busy} />}
          {error && <p role="alert" className="rounded-md border border-bad/40 bg-bad/10 px-3 py-2 text-xs text-bad">{error}</p>}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <p className="text-[11.5px] text-muted">Saved in this browser</p>
            <button type="submit" className={primaryStyle} disabled={busy}>{busy ? "Creating project…" : "Create project"} <ArrowRight size={14} /></button>
          </div>
        </form>
      </main>
    </>
  );
}
