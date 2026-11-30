"use client";

import { Box, ChevronDown, FolderOpen, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { listProjects, watchProjects, type ProjectListItem } from "./store";

const menuItem = "flex items-center gap-2 rounded-md px-2.5 py-2 text-[12px] text-muted hover:bg-hover hover:text-fg aria-current:bg-raised aria-current:text-fg";

export function ProjectMenu({ currentId, onNew = false }: { currentId?: string; onNew?: boolean }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [error, setError] = useState(false);

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) menu.current?.removeAttribute("open");
    };
    document.addEventListener("pointerdown", closeOutside);
    const stop = watchProjects(loadWhenOpen);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      stop();
    };
  }, []);

  function loadWhenOpen() {
    if (!menu.current?.open) return;
    void listProjects().then(
      (saved) => { setProjects(saved.sort((a, b) => a.name.localeCompare(b.name))); setError(false); },
      () => setError(true),
    );
  }

  const close = () => menu.current?.removeAttribute("open");

  return (
    <details ref={menu} onToggle={loadWhenOpen} className="group relative shrink-0"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        close();
        menu.current?.querySelector("summary")?.focus();
      }}>
      <summary aria-label="Projects" className="flex h-7 cursor-pointer list-none items-center gap-1.5 rounded-md border border-line bg-panel px-1.5 text-[12px] text-fg hover:bg-raised sm:px-2 [&::-webkit-details-marker]:hidden">
        <FolderOpen size={14} aria-hidden />
        <span className="hidden sm:inline">Projects</span>
        <ChevronDown size={12} className="text-faint group-open:rotate-180" aria-hidden />
      </summary>
      <nav aria-label="Projects" className="absolute top-9 left-0 z-40 w-60 rounded-lg border border-line bg-panel p-1.5 shadow-xl">
        <Link href="/projects/new" onClick={close} className={menuItem} aria-current={onNew ? "page" : undefined}><Plus size={15} /> New project</Link>
        <Link href="/" onClick={close} className={menuItem} aria-current={!onNew && !currentId ? "page" : undefined}><Box size={15} /> Competition Robot</Link>
        <div className="my-1 border-t border-line" />
        <p className="px-2.5 py-1.5 text-[11px] text-faint">Saved in this browser</p>
        {error ? <p className="px-2.5 pb-2 text-xs text-bad">Unable to read browser storage.</p> :
          projects.length ? <div className="max-h-56 overflow-y-auto">
            {projects.map(({ id, name }) => (
              <Link key={id} href={`/projects/${id}`} prefetch={false} onClick={close} className={menuItem} aria-current={currentId === id ? "page" : undefined}>
                <FolderOpen size={14} className="shrink-0" /><span className="truncate">{name}</span>
              </Link>
            ))}
          </div> : <p className="px-2.5 pb-2 text-xs text-muted">No saved projects</p>}
      </nav>
    </details>
  );
}
