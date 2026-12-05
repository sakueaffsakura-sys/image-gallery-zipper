import { del, get, keys, set } from "idb-keyval";

export type ProcessState = "waiting" | "processing" | "done" | "error";
export type Item = { id: string; url: string; dataUrl?: string; edited?: boolean; processState?: ProcessState | undefined; processError?: string | undefined; preview?: boolean; original?: string | undefined };
export type Project = { id: string; name: string; work: string; context: string; items: Item[]; updatedAt: number; font?: string; autoFont?: boolean | undefined; detectedFont?: string | undefined };
export type GlossaryEntry = { original: string; translation: string };

const P = "project:";
export async function listProjects(): Promise<Project[]> {
  const ids = (await keys()).filter((k): k is string => typeof k === "string" && k.startsWith(P));
  const all = await Promise.all(ids.map((k) => get<Project>(k)));
  return all.filter((p): p is Project => !!p).sort((a, b) => b.updatedAt - a.updatedAt);
}
export const saveProject = (p: Project) => set(P + p.id, { ...p, items: p.items.map(({ preview, ...i }) => ({ ...i, processState: i.processState === "processing" ? "waiting" : i.processState })) });
export const deleteProject = (id: string) => del(P + id);
export function newProject(name = "Novo capítulo"): Project {
  return { id: crypto.randomUUID(), name, work: "", context: "", items: [], updatedAt: Date.now() };
}

const G = "glossary:";
export const getGlossary = async (work: string) => (await get<GlossaryEntry[]>(G + work.trim().toLowerCase())) ?? [];
export const saveGlossary = (work: string, list: GlossaryEntry[]) => set(G + work.trim().toLowerCase(), list);
export const glossaryText = (list: GlossaryEntry[]) => list.filter((g) => g.original.trim()).map((g) => `${g.original} = ${g.translation}`).join("; ");
