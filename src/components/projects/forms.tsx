import type { ReactNode } from "react";

export const fieldStyle = "mt-1.5 block w-full rounded-md border border-line bg-bg px-3 py-2 text-[13px] text-fg placeholder:text-faint disabled:opacity-50";
export const actionStyle = "inline-flex min-h-9 items-center justify-center gap-2 rounded-md border border-line bg-raised px-3 text-[12px] font-medium text-fg hover:bg-hover disabled:cursor-not-allowed disabled:opacity-50";
export const primaryStyle = "inline-flex min-h-9 items-center justify-center gap-2 rounded-md bg-accent px-3 text-[12px] font-semibold text-bg hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50";

export function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return <label className="block text-[12px] font-medium text-muted">{label}{children}</label>;
}

export function GlbField({ disabled }: { disabled?: boolean }) {
  return (
    <Field label="3D model (.glb)">
      <input name="glb" type="file" accept=".glb,model/gltf-binary" className={`${fieldStyle} file:mr-3 file:cursor-pointer file:rounded file:bg-raised file:px-2 file:py-1 file:text-fg`}
        required disabled={disabled} />
      <span className="mt-1.5 block text-[11px] font-normal text-muted">Up to 25 MiB. Export with embedded textures and compression turned off.</span>
    </Field>
  );
}

export function formText(form: FormData, key: string) {
  return String(form.get(key) ?? "");
}

export function formError(error: unknown) {
  if (error instanceof Error) {
    if ("code" in error && error.code === "STATE_VERSION_CONFLICT") return "This project changed in another tab. The latest version is loaded. Review it and try again.";
    return error.message;
  }
  return "Could not save the project.";
}
