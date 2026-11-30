"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";
import { DashboardWorkspace } from "../dashboard/Dashboard";
import { Button } from "../dashboard/ui";
import { LocalModelPanel } from "./LocalModelPanel";
import { ProjectEditor, type EditTarget } from "./ProjectEditor";
import { useLocalProject } from "./useLocalProject";

export function LocalWorkspace({ id }: { id: string }) {
  const local = useLocalProject(id);
  const [editor, setEditor] = useState<EditTarget>();
  const [createdPart, setCreatedPart] = useState<string>();
  const { project, data, edit, attach } = local;

  return (
    <>
      <DashboardWorkspace data={data} projectName={project?.name ?? "Local project"} localProjectId={id} requestedNodeId={createdPart}
        projectTools={<Button onClick={() => setEditor({ section: "part" })}><Pencil size={12} /> Edit project</Button>}
        renderModel={(props, commit) => project && (
          <LocalModelPanel project={project} commit={commit} onEdit={setEditor} edit={edit} {...props} />
        )} />
      {project && editor && <ProjectEditor project={project} target={editor} edit={edit} attach={attach}
        onClose={() => setEditor(undefined)} onCreated={setCreatedPart} />}
    </>
  );
}
