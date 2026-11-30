import { assertExpectedStateVersion } from "../../engine/versioning";
import type { LocalProject } from "./project";

const DATABASE = "phylo-local-projects";
const PROJECTS = "projects";
const MODELS = "models";
const CHANGES = "phylo-local-project-changes";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error("Browser storage is unavailable. Open Phylo in a browser that supports IndexedDB."));
      return;
    }
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(PROJECTS, { keyPath: "id" });
      request.result.createObjectStore(MODELS);
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

function storageError(error: unknown) {
  return error instanceof DOMException && error.name === "QuotaExceededError"
    ? new Error("Browser storage is full. Free up space or choose a smaller GLB, then try again.")
    : error;
}

async function transaction<T>(
  stores: string[], mode: IDBTransactionMode, work: (tx: IDBTransaction, done: (value: T) => void, fail: (error: unknown) => void) => void,
): Promise<T> {
  const db = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      let result: T;
      let failure: unknown;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(storageError(failure ?? tx.error ?? new Error("Browser storage transaction was interrupted.")));
      // Preserve the underlying request error when the transaction aborts.
      tx.onerror = (event) => { failure ??= (event.target as IDBRequest).error; };
      const fail = (error: unknown) => {
        failure = error;
        tx.abort();
      };
      try {
        work(tx, (value) => { result = value; }, fail);
      } catch (error) {
        fail(error);
      }
    });
  } finally {
    db.close();
  }
}

function read<T>(store: string, get: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return transaction([store], "readonly", (tx, done) => {
    const request = get(tx.objectStore(store));
    request.onsuccess = () => done(request.result);
  });
}

export interface ProjectListItem { id: string; name: string }

export function listProjects(): Promise<ProjectListItem[]> {
  return transaction([PROJECTS], "readonly", (tx, done) => {
    const projects: ProjectListItem[] = [];
    const request = tx.objectStore(PROJECTS).openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) { done(projects); return; }
      const { id, name } = cursor.value as LocalProject;
      projects.push({ id, name });
      cursor.continue();
    };
  });
}

export async function readProject(id: string): Promise<LocalProject> {
  const project: LocalProject | undefined = await read(PROJECTS, (store) => store.get(id));
  if (!project) throw new Error("This project could not be found in this browser. Open Projects to choose a saved workspace.");
  return project;
}

export async function readModel(id: string): Promise<Blob> {
  const model: Blob | undefined = await read(MODELS, (store) => store.get(id));
  if (!model) throw new Error("The saved 3D file is unavailable. You can still use its parts list or attach another model.");
  return model;
}

export async function saveNewProject(project: LocalProject, asset?: Blob): Promise<void> {
  await transaction<void>(asset ? [PROJECTS, MODELS] : [PROJECTS], "readwrite", (tx, done) => {
    tx.objectStore(PROJECTS).add(project);
    if (asset && project.model) tx.objectStore(MODELS).add(asset, project.model.assetId);
    done();
  });
  notifyChange(project.id);
}

export async function updateProject<T>(
  id: string, expectedVersion: number,
  change: (project: LocalProject) => { project: LocalProject; value: T },
  asset?: Blob,
): Promise<{ project: LocalProject; value: T }> {
  const saved = await transaction<{ project: LocalProject; value: T }>(
    asset ? [PROJECTS, MODELS] : [PROJECTS], "readwrite", (tx, done, fail) => {
      const projects = tx.objectStore(PROJECTS);
      const request = projects.get(id);
      request.onsuccess = () => {
        try {
          const current = request.result as LocalProject | undefined;
          if (!current) throw new Error("This project could not be found in this browser.");
          assertExpectedStateVersion(current.state, expectedVersion);
          const updated = change(current);
          if (asset && updated.project.model) {
            const models = tx.objectStore(MODELS);
            models.add(asset, updated.project.model.assetId);
            if (current.model) models.delete(current.model.assetId);
          }
          projects.put(updated.project);
          done(updated);
        } catch (error) {
          fail(error);
        }
      };
    },
  );
  notifyChange(id);
  return saved;
}

function notifyChange(id: string) {
  if (typeof BroadcastChannel === "undefined") return;
  try {
    const channel = new BroadcastChannel(CHANGES);
    channel.postMessage(id);
    channel.close();
  } catch {
    // Persistence has already succeeded. Other tabs can refresh on focus.
  }
}

export function watchProjects(onChange: (id: string) => void) {
  if (typeof BroadcastChannel === "undefined") return () => {};
  try {
    const channel = new BroadcastChannel(CHANGES);
    channel.onmessage = (event) => {
      if (typeof event.data === "string") onChange(event.data);
    };
    return () => channel.close();
  } catch {
    return () => {};
  }
}
