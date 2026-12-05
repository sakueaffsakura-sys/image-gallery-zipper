import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { importFromApi } from "@/lib/api-import.functions";
import { extractImages } from "@/lib/api-import";
import { zipSync, type Zippable } from "fflate";
import { Button } from "@/components/ui/button";
import { Menu, ArrowDownAZ, BookOpen, CopyPlus, RotateCcw, Search, CheckCircle2, CircleStop, FileArchive, FileText, FolderOpen, Images, Keyboard, Link2, Pencil, Play, Plus, RefreshCw, Sparkles, Trash2, TriangleAlert, Upload, X } from "lucide-react";
import { ImageEditor } from "@/components/ImageEditor";
import { ReaderMode } from "@/components/ReaderMode";
import { AiAccountDialog } from "@/components/AiAccountDialog";
import { fetchImageData } from "@/lib/image.functions";
import { analyzeChapter, identifyFont, type ScriptLine } from "@/lib/translate.functions";
import { ensureCloudFont, listCloudFonts } from "@/lib/font-library.functions";
import { loadCloudFont } from "@/lib/font-library";
import { letterPage } from "@/lib/lettering";
import { restoreArtworkRegions } from "@/lib/selective-restoration";
import { comicFonts } from "@/lib/comic-fonts";
import { deleteProject, getGlossary, glossaryText, listProjects, newProject, saveGlossary, saveProject, type GlossaryEntry, type Item, type Project } from "@/lib/projects";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ZipShot Studio — Tradução de mangá, manhwa e comics" },
      { name: "description", content: "Painel para importar capítulos, traduzir com IA, editar balões, salvar projetos e exportar em ZIP, CBZ ou PDF." },
      { property: "og:title", content: "ZipShot Studio — Estúdio de scanlation" },
      { property: "og:description", content: "Traduza capítulos inteiros com IA, revise no modo leitura e exporte em ZIP, CBZ ou PDF." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const IMG_RE = /\.(jpe?g|png|webp|gif|avif|svg|bmp)(\?|$)/i;
const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function Index() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [glossary, setGlossary] = useState<GlossaryEntry[]>([]);
  const [raw, setRaw] = useState("");
  const [onlyImages, setOnlyImages] = useState(true);
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [readerOpen, setReaderOpen] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchCurrent, setBatchCurrent] = useState(0);
  const [batchTotal, setBatchTotal] = useState(0);
  const [selectMode, setSelectMode] = useState(false);
  const lastPicked = useRef<string | null>(null);
  const [filter, setFilter] = useState<"all" | "todo" | "done" | "error">("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showKeys, setShowKeys] = useState(false);
  const [search, setSearch] = useState("");
  const [sideOpen, setSideOpen] = useState(false);
  const stopRequested = useRef(false);
  const loadImage = useServerFn(fetchImageData);
  const runAnalyzeChapter = useServerFn(analyzeChapter);
  const runIdentifyFont = useServerFn(identifyFont);
  const runEnsureFont = useServerFn(ensureCloudFont);
  const runListFonts = useServerFn(listCloudFonts);
  const [libraryFonts, setLibraryFonts] = useState<string[]>([]);
  const fontRef = useRef<string>("Comic Neue");
  const [batchPhase, setBatchPhase] = useState("");

  const items = project?.items ?? [];
  const setItems = (fn: (prev: Item[]) => Item[]) => setProject((p) => (p ? { ...p, items: fn(p.items) } : p));
  const fullContext = [project?.context, glossary.length ? `Glossário obrigatório: ${glossaryText(glossary)}` : ""].filter(Boolean).join("\n");
  const editing = items.find((i) => i.id === editingId) ?? null;

  useEffect(() => {
    listProjects().then((list) => {
      if (list.length) { setProjects(list); setProject(list[0] ?? null); }
      else { const p = newProject("Capítulo 1"); setProjects([p]); setProject(p); }
    });
  }, []);
  // Fonts already saved in the shared library: load them so lettering and the picker can use them.
  useEffect(() => {
    runListFonts().then(async (list) => {
      await Promise.allSettled(list.map((f) => loadCloudFont(f)));
      setLibraryFonts(list.map((f) => f.name));
    }).catch(() => {});
  }, [runListFonts]);
  useEffect(() => { fontRef.current = project?.font || "Comic Neue"; }, [project?.font]);
  // autosave
  useEffect(() => {
    if (!project) return;
    const t = setTimeout(() => {
      const p = { ...project, updatedAt: Date.now() };
      void saveProject(p);
      setProjects((list) => [p, ...list.filter((x) => x.id !== p.id)]);
    }, 600);
    return () => clearTimeout(t);
  }, [project]);
  useEffect(() => { if (project?.work) getGlossary(project.work).then(setGlossary); else setGlossary([]); }, [project?.id, project?.work]);

  const parsed = useMemo(() => raw.split(/\s+/).filter((s) => /^https?:\/\//i.test(s)), [raw]);
  const stats = {
    total: items.length,
    edited: items.filter((i) => i.edited).length,
    done: items.filter((i) => i.processState === "done").length,
    error: items.filter((i) => i.processState === "error").length,
  };
  const visible = items.filter((i) => filter === "all" ? true : filter === "done" ? i.processState === "done" || i.edited : filter === "error" ? i.processState === "error" : !i.edited && i.processState !== "done");

  const fromApi = useServerFn(importFromApi);
  async function add() {
    let list = onlyImages ? parsed.filter((u) => IMG_RE.test(u)) : parsed;
    let title = "";
    const text = raw.trim();
    try {
      if (text.startsWith("{") || text.startsWith("[")) { const r = extractImages(JSON.parse(text)); list = r.urls; title = r.title; }
      else {
        const apis = parsed.filter((u) => !IMG_RE.test(u));
        for (const u of apis) { setStatus("Lendo API…"); const r = await fromApi({ data: { url: u } }); list = [...list, ...r.urls]; title ||= r.title; }
      }
    } catch (e) { setStatus(`Não foi possível ler a API: ${e instanceof Error ? e.message : "erro"}`); return; }
    if (title && project && /^Capítulo \d+$/.test(project.name)) setProject({ ...project, name: title });
    const existing = new Set(items.map((i) => i.url));
    const next = list.filter((u) => !existing.has(u)).map((u) => ({ id: uid(), url: u }));
    setItems((prev) => [...prev, ...next]);
    setRaw("");
    setStatus(next.length ? `${next.length} página(s) adicionada(s).` : "Nenhum link novo de imagem encontrado.");
  }

  async function addFiles(files: FileList | null) {
    const list = Array.from(files ?? []).filter((f) => f.type.startsWith("image/")).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (!list.length) return setStatus("Nenhum arquivo de imagem selecionado.");
    const read = (f: File) => new Promise<Item>((ok, fail) => { const fr = new FileReader(); fr.onload = () => ok({ id: uid(), url: f.name, dataUrl: String(fr.result) }); fr.onerror = fail; fr.readAsDataURL(f); });
    try { const next = await Promise.all(list.map(read)); setItems((p) => [...p, ...next]); setStatus(`${next.length} página(s) do computador adicionada(s).`); }
    catch { setStatus("Não foi possível ler alguns arquivos."); }
  }

  async function sourceDataUrl(item: Item) {
    if (item.dataUrl?.startsWith("data:image/")) return item.dataUrl;
    return (await loadImage({ data: { url: item.url } })).dataUrl;
  }
  const updateItem = (id: string, patch: Partial<Item>) => setItems((c) => c.map((i) => (i.id === id ? { ...i, ...patch } : i)));

  async function shrink(dataUrl: string) {
    const img = new Image(); img.src = dataUrl; await img.decode();
    const scale = Math.min(1, 1600 / img.width, 4000 / img.height);
    const c = document.createElement("canvas"); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.85);
  }

  const scriptCache = useRef(new Map<string, ScriptLine[]>());
  const originals = useRef(new Map<string, string>());
  async function originalOf(item: Item) {
    if (item.original) return item.original;
    const known = originals.current.get(item.id);
    if (known) return known;
    const src = await sourceDataUrl(item);
    if (item.processState !== "done") originals.current.set(item.id, src);
    return src;
  }

  async function analyzeAll(ids: Set<string>, onReady: (ready: Item[]) => Promise<void>) {
    if (items.every((i) => !ids.has(i.id) || scriptCache.current.has(i.id))) { await onReady(items.filter((i) => ids.has(i.id))); return; }
    const read = async (images: string[], startPage: number) => {
      for (let attempt = 0; ; attempt++) {
        try { return await runAnalyzeChapter({ data: { images, startPage, context: fullContext, previous } }); }
        catch (e) { if (attempt >= 3 || stopRequested.current || (e instanceof Error && e.message.startsWith("SEM_CREDITOS"))) throw e; await new Promise((ok) => setTimeout(ok, 2000 * 2 ** attempt)); }
      }
    };
    let previous = "";
    let start = 0;
    // Lettering runs in the background while the next window is being read.
    let chain = Promise.resolve();
    const queueReady = (ready: Item[]) => { chain = chain.then(() => onReady(ready)); };
    while (start < items.length) {
      if (stopRequested.current) { await chain; return; }
      const pair = items.slice(start, start + 2);
      if (pair.every((it) => scriptCache.current.has(it.id))) { queueReady(pair.filter((it) => ids.has(it.id))); start += pair.length; continue; }
      const pairLabel = pair.length === 1 ? `página ${start + 1}` : `páginas ${start + 1}–${start + 2}`;
      let msg = `Analisando 2 por vez: ${pairLabel} de ${items.length}`;
      setStatus(msg + "…"); setBatchPhase(msg);
      let window = pair;
      let images = await Promise.all(window.map(async (i) => shrink(await originalOf(i))));
      let res = await read(images, start + 1);
      if (res.trailingCut && items[start + 2]) {
        window = items.slice(start, start + 3);
        msg = `Fala cortada detectada: analisando páginas ${start + 1}–${start + 3} juntas`;
        setStatus(msg + "…"); setBatchPhase(msg);
        images = await Promise.all(window.map(async (i) => shrink(await originalOf(i))));
        res = await read(images, start + 1);
      }
      for (const pg of res.pages) {
        const index = pg.page - 1;
        const it = items[index];
        if (it && index >= start && index < start + window.length) scriptCache.current.set(it.id, pg.lines);
      }
      // The third page supplies continuation context, then becomes the first page of the next pair.
      const advance = window.length === 3 ? 2 : window.length;
      for (const it of window.slice(0, advance)) if (!scriptCache.current.has(it.id)) scriptCache.current.set(it.id, []);
      previous = res.summary.slice(0, 5000);
      queueReady(window.slice(0, advance).filter((it) => ids.has(it.id)));
      start += Math.max(1, advance);
    }
    await chain;
  }

  /** Crops the biggest speech balloon text, asks the AI which font it is, downloads a similar one to the library and selects it. */
  async function autoDetectFont(item: Item, lines: ScriptLine[]) {
    const line = [...lines].filter((l) => l.kind !== "grito" && l.original.trim()).sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3])[0];
    if (!line) return false;
    const msg = "Identificando a fonte dos balões…";
    setStatus(msg); setBatchPhase(msg);
    try {
      const img = new Image(); img.src = await originalOf(item); await img.decode();
      const [x, y, w, h] = line.box.map((n) => n / 1000);
      const pad = 0.15;
      const sx = Math.max(0, (x! - w! * pad) * img.width), sy = Math.max(0, (y! - h! * pad) * img.height);
      const sw = Math.min(img.width - sx, w! * (1 + 2 * pad) * img.width), sh = Math.min(img.height - sy, h! * (1 + 2 * pad) * img.height);
      if (sw < 12 || sh < 12) return false;
      const c = document.createElement("canvas"); c.width = Math.round(sw); c.height = Math.round(sh);
      c.getContext("2d")!.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
      const match = await runIdentifyFont({ data: { imageDataUrl: c.toDataURL("image/png") } });
      const candidates = [...new Set([...match.googleFonts, match.fontName])].slice(0, 8);
      const font = await runEnsureFont({ data: { candidates, detectedFont: match.fontName } });
      await loadCloudFont(font);
      fontRef.current = font.name;
      setLibraryFonts((l) => l.includes(font.name) ? l : [...l, font.name]);
      setProject((p) => p ? { ...p, font: font.name, detectedFont: match.fontName } : p);
      setStatus(`Fonte identificada: ${match.fontName} → usando ${font.name}.`);
      return true;
    } catch (e) {
      setStatus(`Não consegui identificar a fonte (${e instanceof Error ? e.message : "erro"}). Seguindo com ${fontRef.current}.`);
      return false;
    }
  }

  async function processOne(item: Item, position: number, track = true) {
    if (track) setBatchCurrent(position + 1);
    const lines = scriptCache.current.get(item.id);
    if (!lines) { updateItem(item.id, { processState: "error", processError: "Página não foi lida pela análise do capítulo." }); return; }
    if (!lines.length) { updateItem(item.id, { processState: "done", processError: undefined, preview: false }); return; }
    updateItem(item.id, { processState: "processing", processError: undefined, preview: false });
    try {
      const original = await originalOf(item);
      const restoreCount = lines.filter((line) => line.needsArtworkRestore).length;
      const restored = restoreCount
        ? await restoreArtworkRegions(original, lines, (current, total) => {
            const phase = `Reconstruindo desenho: área ${current} de ${total} · página ${position + 1}`;
            setBatchPhase(phase);
            setStatus(phase + "…");
          })
        : original;
      const dataUrl = await letterPage(restored, lines, fontRef.current);
      updateItem(item.id, { dataUrl, original, edited: true, processState: "done", preview: false });
    } catch (e) {
      updateItem(item.id, { processState: "error", processError: e instanceof Error ? e.message : "Não foi possível processar esta página.", preview: false });
    }
  }

  async function processChapter(mode: "all" | "failed" | "selected" = "all") {
    if (!items.length || batchBusy) return;
    stopRequested.current = false;
    setBatchBusy(true);
    setBatchTotal(items.length);
    const queue = items.filter((i) => mode === "failed" ? i.processState === "error" : mode === "selected" ? selected.has(i.id) : i.processState !== "done");
    try {
      let fontChecked = project?.autoFont === false || !!project?.detectedFont;
      await analyzeAll(new Set(queue.map((i) => i.id)), async (ready) => {
        for (const item of ready) {
          if (stopRequested.current) return;
          if (!fontChecked) { const l = scriptCache.current.get(item.id); if (l?.length) { fontChecked = true; await autoDetectFont(item, l); } }
          await processOne(item, items.findIndex((c) => c.id === item.id));
        }
        setBatchPhase("");
      });
    } catch (e) {
      setBatchPhase(""); setBatchBusy(false);
      setStatus(`A leitura parou: ${e instanceof Error ? e.message.replace(/^SEM_CREDITOS: /, "") : "erro"} As páginas já traduzidas foram mantidas; clique em Traduzir capítulo para continuar.`);
      return;
    }
    setBatchBusy(false);
    setStatus(stopRequested.current ? "Automação pausada. O progresso foi mantido." : "Automação concluída. Revise as páginas no modo leitura.");
  }

  /**
   * Translates only the chosen pages, several at the same time.
   * Each page is read with its next page as context (so cut speech is joined), and
   * windows run in parallel instead of walking the whole chapter from page 1.
   */
  async function translateSelected(ids = selected) {
    const chosen = items.filter((i) => ids.has(i.id));
    if (!chosen.length || batchBusy) return;
    stopRequested.current = false;
    setBatchBusy(true); setBatchCurrent(0); setBatchTotal(chosen.length);
    let done = 0;
    const tick = () => { done++; setBatchCurrent(done); setStatus(`Traduzindo ao mesmo tempo: ${done} de ${chosen.length} página(s) prontas…`); };
    // Group consecutive chosen pages into windows of up to 2.
    const windows: Item[][] = [];
    for (const it of chosen) {
      const last = windows.at(-1), prev = last?.at(-1);
      if (last && prev && last.length < 2 && items.indexOf(prev) + 1 === items.indexOf(it)) last.push(it);
      else windows.push([it]);
    }
    for (const it of chosen) updateItem(it.id, { processState: "waiting", processError: undefined });
    setStatus(`Traduzindo ${chosen.length} página(s) ao mesmo tempo…`);
    let fontChecked = project?.autoFont === false || !!project?.detectedFont;
    const failures: string[] = [];
    await pool(windows, 3, async (win) => {
      if (stopRequested.current) return;
      try {
        const start = items.indexOf(win[0]!);
        const missing = win.filter((it) => !scriptCache.current.has(it.id));
        if (missing.length) {
          const after = items[start + win.length];
          const view = after ? [...win, after] : win; // next page only as context for cut speech
          const images = await Promise.all(view.map(async (i) => shrink(await originalOf(i))));
          let res;
          for (let attempt = 0; ; attempt++) {
            try { res = await runAnalyzeChapter({ data: { images, startPage: start + 1, context: fullContext, previous: "" } }); break; }
            catch (e) { if (attempt >= 2 || stopRequested.current || (e instanceof Error && e.message.startsWith("SEM_CREDITOS"))) throw e; await new Promise((ok) => setTimeout(ok, 2000 * 2 ** attempt)); }
          }
          for (const pg of res.pages) { const it = items[pg.page - 1]; if (it && win.includes(it)) scriptCache.current.set(it.id, pg.lines); }
          for (const it of win) if (!scriptCache.current.has(it.id)) scriptCache.current.set(it.id, []);
        }
        if (!fontChecked) { const first = win.find((it) => scriptCache.current.get(it.id)?.length); if (first) { fontChecked = true; await autoDetectFont(first, scriptCache.current.get(first.id)!); } }
        await Promise.all(win.map(async (it) => { if (!stopRequested.current) { await processOne(it, items.indexOf(it), false); tick(); } }));
      } catch (e) {
        const msg = e instanceof Error ? e.message.replace(/^SEM_CREDITOS: /, "") : "erro";
        failures.push(msg);
        for (const it of win) updateItem(it.id, { processState: "error", processError: msg });
        if (e instanceof Error && e.message.startsWith("SEM_CREDITOS")) stopRequested.current = true; // out of credits: stop the rest
      }
    });
    setBatchBusy(false); setBatchPhase("");
    setStatus(stopRequested.current && !failures.length ? "Tradução pausada. O progresso foi mantido."
      : failures.length ? `Terminou com ${failures.length} falha(s): ${failures[0]} Use "Falhas" para tentar de novo.`
      : `${chosen.length} página(s) traduzida(s). Revise no modo leitura.`);
    setSelected(new Set()); setSelectMode(false);
  }

  function pick(id: string, range: boolean) {
    setSelected((s) => {
      const n = new Set(s);
      if (range && lastPicked.current) {
        const a = items.findIndex((i) => i.id === lastPicked.current), b = items.findIndex((i) => i.id === id);
        if (a >= 0 && b >= 0) { for (const it of items.slice(Math.min(a, b), Math.max(a, b) + 1)) n.add(it.id); return n; }
      }
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
    lastPicked.current = id;
  }

  function move(id: string, dir: number) {
    setItems((prev) => { const a = prev.findIndex((i) => i.id === id), b = a + dir; if (a < 0 || b < 0 || b >= prev.length) return prev; const c = [...prev]; const [it] = c.splice(a, 1); if (it) c.splice(b, 0, it); return c; });
  }
  function dropOn(targetId: string) {
    if (!dragId || dragId === targetId) return;
    setItems((prev) => { const a = prev.findIndex((i) => i.id === dragId), b = prev.findIndex((i) => i.id === targetId); if (a < 0 || b < 0) return prev; const c = [...prev]; const [it] = c.splice(a, 1); if (it) c.splice(b, 0, it); return c; });
    setDragId(null);
  }
  function revertPage(id: string) {
    const it = items.find((i) => i.id === id);
    if (!it?.original) return;
    scriptCache.current.delete(id);
    updateItem(id, { dataUrl: it.original, original: undefined, edited: false, processState: undefined, processError: undefined });
    setStatus("Página voltou ao original.");
  }
  function removeSelected() { setItems((p) => p.filter((i) => !selected.has(i.id))); setSelected(new Set()); }
  function sortByName() { setItems((p) => [...p].sort((a, b) => a.url.localeCompare(b.url, undefined, { numeric: true }))); }

  const fileBase = (project?.name || "capitulo").replace(/[^\p{L}\p{N}\- ]/gu, "").trim().replace(/\s+/g, "-") || "capitulo";
  function saveBlob(blob: Blob, name: string) { const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }

  /** Runs fn over items with limited parallelism, keeping result order. */
  async function pool<T, R>(list: T[], limit: number, fn: (x: T, i: number) => Promise<R>) {
    const out: R[] = new Array(list.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(limit, list.length) }, async () => {
      while (next < list.length) { const i = next++; out[i] = await fn(list[i]!, i); }
    }));
    return out;
  }

  async function exportArchive(ext: "zip" | "cbz") {
    if (!items.length) return;
    setBusy(ext);
    try {
      let done = 0;
      const failed: number[] = [];
      const files: Zippable = {};
      const pad = Math.max(3, String(items.length).length);
      await pool(items, 4, async (item, i) => {
        try {
          const url = await sourceDataUrl(item);
          const [head, b64 = ""] = url.split(",");
          const type = head?.slice(5).split(";")[0] ?? "image/jpeg";
          const e = type.includes("png") ? "png" : type.includes("webp") ? "webp" : type.includes("gif") ? "gif" : type.includes("avif") ? "avif" : "jpg";
          // Images are already compressed: store without deflate (much faster, same size).
          files[`${String(i + 1).padStart(pad, "0")}.${e}`] = [Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), { level: 0 }];
        } catch { failed.push(i + 1); }
        setStatus(`Compactando: ${++done} de ${items.length}…`);
      });
      if (!Object.keys(files).length) return setStatus("Nenhuma imagem pôde ser baixada.");
      const zipped = zipSync(files);
      saveBlob(new Blob([zipped as BlobPart], { type: ext === "cbz" ? "application/vnd.comicbook+zip" : "application/zip" }), `${fileBase}.${ext}`);
      setStatus(`${ext.toUpperCase()} pronto com ${Object.keys(files).length} página(s)${failed.length ? ` · falharam: ${failed.join(", ")}` : ""}.`);
    } catch { setStatus("Falha ao gerar o arquivo. Tente novamente."); }
    finally { setBusy(""); }
  }

  async function exportPdf() {
    if (!items.length) return;
    setBusy("pdf");
    try {
      const { jsPDF } = await import("jspdf");
      let pdf: InstanceType<typeof jsPDF> | null = null;
      const skipped: number[] = [];
      for (let i = 0; i < items.length; i++) {
        setStatus(`Montando PDF: página ${i + 1} de ${items.length}…`);
        const item = items[i]; if (!item) continue;
        let url: string;
        try { url = await sourceDataUrl(item); } catch { skipped.push(i + 1); continue; }
        const img = new Image(); img.src = url; await img.decode();
        const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const ctx = c.getContext("2d")!; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0);
        const jpg = c.toDataURL("image/jpeg", 0.9);
        const o = img.width > img.height ? "l" : "p";
        if (!pdf) pdf = new jsPDF({ orientation: o, unit: "px", format: [img.width, img.height], hotfixes: ["px_scaling"] });
        else pdf.addPage([img.width, img.height], o);
        pdf.addImage(jpg, "JPEG", 0, 0, img.width, img.height);
      }
      if (!pdf) return setStatus("Nenhuma imagem pôde ser baixada.");
      saveBlob(pdf.output("blob"), `${fileBase}.pdf`);
      setStatus(`PDF pronto.${skipped.length ? ` Páginas que falharam: ${skipped.join(", ")}.` : ""}`);
    } catch { setStatus("Falha ao gerar o PDF."); }
    finally { setBusy(""); }
  }

  function createProject() { const p = newProject(`Capítulo ${projects.length + 1}`); p.work = project?.work ?? ""; setProjects((l) => [p, ...l]); setProject(p); setSelected(new Set()); }
  function duplicateProject() {
    if (!project) return;
    const p: Project = { ...structuredClone(project), id: crypto.randomUUID(), name: `${project.name} (cópia)`, updatedAt: Date.now() };
    setProjects((l) => [p, ...l]); setProject(p); setSelected(new Set());
  }
  async function removeProject(id: string) {
    if (!confirm("Excluir este projeto e todas as páginas dele?")) return;
    await deleteProject(id);
    const rest = projects.filter((p) => p.id !== id);
    if (!rest.length) rest.push(newProject("Capítulo 1"));
    setProjects(rest);
    if (project?.id === id) setProject(rest[0] ?? null);
  }
  function setGloss(list: GlossaryEntry[]) { setGlossary(list); if (project?.work) void saveGlossary(project.work, list); }

  const [aiOpen, setAiOpen] = useState(false);
  const pct = items.length ? Math.round((items.filter((i) => i.processState === "done" || i.edited).length / items.length) * 100) : 0;
  if (!project) return <main className="dash-loading">Carregando projetos…</main>;

  return (
    <main className="dash">
      <div className="dash-mobilebar">
        <button aria-label="Abrir capítulos" onClick={() => setSideOpen(true)}><Menu size={20}/></button>
        <div className="dash-brand"><span>ZIPSHOT</span><em>STUDIO</em></div>
        <span className="dash-mobile-count">{items.length} pág.</span>
      </div>
      {sideOpen && <div className="dash-backdrop" onClick={() => setSideOpen(false)}/>}
      <aside className={`dash-side ${sideOpen ? "open" : ""}`}>
        <div className="dash-brand"><span>ZIPSHOT</span><em>STUDIO</em></div>
        <Button className="w-full" onClick={() => { createProject(); setSideOpen(false); }}><Plus size={16}/> Novo capítulo</Button>
        <Button variant="ghost" className="w-full" onClick={duplicateProject}><CopyPlus size={16}/> Duplicar capítulo</Button>
        <Button variant="ghost" className="w-full" onClick={() => setAiOpen(true)}><Sparkles size={16}/> Conta de IA</Button>
        <AiAccountDialog open={aiOpen} onOpenChange={setAiOpen}/>
        <label className="dash-search"><Search size={14}/><input aria-label="Buscar capítulos" placeholder="Buscar obra ou capítulo…" value={search} onChange={(e) => setSearch(e.target.value)}/></label>
        <div className="dash-projects">
          {Object.entries(projects.filter((p) => `${p.name} ${p.work}`.toLowerCase().includes(search.toLowerCase())).reduce<Record<string, Project[]>>((g, p) => { (g[p.work || "Sem obra"] ??= []).push(p); return g; }, {})).map(([work, list]) => (
            <div key={work} className="dash-group">
              <p className="dash-label">{work} <span>{list.length}</span></p>
              <ul>
                {list.map((p) => (
                  <li key={p.id} className={p.id === project.id ? "active" : ""}>
                    <button onClick={() => { setProject(p); setSelected(new Set()); setSideOpen(false); }}>
                      <FolderOpen size={14}/><span><strong>{p.name || "Sem nome"}</strong><small>{p.items.length} pág. · {p.items.length ? Math.round((p.items.filter((i) => i.processState === "done" || i.edited).length / p.items.length) * 100) : 0}% · {new Date(p.updatedAt).toLocaleDateString("pt-BR")}</small></span>
                    </button>
                    <button aria-label="Excluir projeto" className="dash-del" onClick={() => void removeProject(p.id)}><Trash2 size={13}/></button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <button className="dash-keys" onClick={() => setShowKeys(true)}><Keyboard size={14}/> Atalhos do editor</button>
      </aside>

      <div className="dash-main">
        <header className="dash-head">
          <div className="dash-titles">
            <p className="dash-kicker"><Sparkles size={14}/> MANGÁ · MANHWA · COMICS</p>
            <input aria-label="Nome do capítulo" className="dash-title" value={project.name} onChange={(e) => setProject({ ...project, name: e.target.value })}/>
            <input aria-label="Nome da obra" className="dash-work" placeholder="Nome da obra (ativa o glossário fixo)" value={project.work} onChange={(e) => setProject({ ...project, work: e.target.value })}/>
          </div>
          <div className="dash-export">
            <Button variant="outline" onClick={() => setReaderOpen(true)} disabled={!items.length}><BookOpen size={16}/> Ler & editar</Button>
            <Button variant="secondary" onClick={() => void exportArchive("zip")} disabled={!items.length || !!busy}><FileArchive size={16}/> {busy === "zip" ? "…" : "ZIP"}</Button>
            <Button variant="secondary" onClick={() => void exportArchive("cbz")} disabled={!items.length || !!busy}><BookOpen size={16}/> {busy === "cbz" ? "…" : "CBZ"}</Button>
            <Button variant="secondary" onClick={() => void exportPdf()} disabled={!items.length || !!busy}><FileText size={16}/> {busy === "pdf" ? "…" : "PDF"}</Button>
          </div>
        </header>

        <section className="dash-stats">
          <div><Images size={18}/><strong>{stats.total}</strong><span>Páginas</span></div>
          <div><CheckCircle2 size={18}/><strong>{stats.done}</strong><span>Traduzidas pela IA</span></div>
          <div><Pencil size={18}/><strong>{stats.edited}</strong><span>Editadas</span></div>
          <div className={stats.error ? "warn" : ""}><TriangleAlert size={18}/><strong>{stats.error}</strong><span>Para revisar</span></div>
          <div className="dash-ring" style={{ ["--p" as string]: `${pct}%` }}><strong>{pct}%</strong><span>Progresso</span></div>
        </section>

        <div className="dash-grid">
          <section className="dash-card">
            <h2><Link2 size={16}/> Importar páginas</h2>
            <textarea value={raw} onChange={(e) => setRaw(e.target.value)} rows={3} placeholder="Cole links de imagens, um link de API JSON ou o próprio JSON…"/>
            <div className="dash-row">
              <Button onClick={() => void add()} disabled={!parsed.length && !/^[[{]/.test(raw.trim())}><Plus size={16}/> Adicionar {parsed.length ? `(${parsed.length})` : ""}</Button>
              <label className="dash-file"><Upload size={16}/> Do computador<input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }}/></label>
              <label className="dash-check"><input type="checkbox" checked={onlyImages} onChange={(e) => setOnlyImages(e.target.checked)}/> Só imagens</label>
            </div>
          </section>

          <section className="dash-card dash-auto">
            <h2><Sparkles size={16}/> Super automação</h2>
            <textarea aria-label="Contexto do capítulo" value={project.context} onChange={(e) => setProject({ ...project, context: e.target.value })} rows={3} placeholder="Contexto da cena, personalidade dos personagens, tom…"/>
            <label className="dash-font">Fonte da tradução
              <select aria-label="Fonte da tradução automática" value={project.font || "Comic Neue"} style={{ fontFamily: project.font || "Comic Neue" }} onChange={(e) => setProject({ ...project, font: e.target.value })}>
                <optgroup label="Padrão">{comicFonts.map((f) => <option key={f} value={f}>{f}</option>)}</optgroup>
                {libraryFonts.filter((f) => !comicFonts.includes(f)).length > 0 && <optgroup label="Biblioteca (baixadas)">{libraryFonts.filter((f) => !comicFonts.includes(f)).map((f) => <option key={f} value={f}>{f}</option>)}</optgroup>}
                {project.font && !comicFonts.includes(project.font) && !libraryFonts.includes(project.font) && <option value={project.font}>{project.font}</option>}
              </select>
            </label>
            <label className="dash-check"><input type="checkbox" checked={project.autoFont !== false} onChange={(e) => setProject({ ...project, autoFont: e.target.checked, detectedFont: e.target.checked ? undefined : project.detectedFont })}/> Detectar a fonte dos balões automaticamente{project.detectedFont && <> · <em>original: {project.detectedFont}</em> <button type="button" className="text-primary underline" onClick={() => setProject({ ...project, detectedFont: undefined })}>detectar de novo</button></>}</label>
            <div className="dash-row">
              {batchBusy ? <Button variant="destructive" onClick={() => { stopRequested.current = true; }}><CircleStop size={16}/> Pausar</Button> : <Button onClick={() => void processChapter()} disabled={!items.length}><Play size={16}/> Traduzir capítulo</Button>}
              <Button variant="secondary" onClick={() => void translateSelected()} disabled={batchBusy || !selected.size}>Traduzir selecionadas ({selected.size})</Button>
              <Button variant="ghost" onClick={() => void processChapter("failed")} disabled={batchBusy || !stats.error}><RefreshCw size={16}/> Falhas</Button>
            </div>
            {batchBusy && <div className="automation-progress" role="status"><div style={{ width: `${Math.max(4, (batchCurrent / (batchTotal || items.length)) * 100)}%` }}/><span>{batchTotal && batchTotal !== items.length ? `${batchCurrent} de ${batchTotal} selecionadas` : `Página ${batchCurrent} de ${items.length}`}</span></div>}
          </section>

          <section className="dash-card dash-gloss">
            <h2>Glossário fixo {project.work && <small>· {project.work}</small>}</h2>
            {!project.work ? <p className="dash-muted">Dê um nome à obra para guardar termos que valem em todos os capítulos.</p> : <>
              <div className="dash-gloss-list">
                {glossary.map((g, i) => (
                  <div key={i} className="dash-gloss-row">
                    <input aria-label="Termo original" value={g.original} placeholder="Original" onChange={(e) => setGloss(glossary.map((x, j) => j === i ? { ...x, original: e.target.value } : x))}/>
                    <span>→</span>
                    <input aria-label="Tradução" value={g.translation} placeholder="Tradução" onChange={(e) => setGloss(glossary.map((x, j) => j === i ? { ...x, translation: e.target.value } : x))}/>
                    <button aria-label="Remover termo" onClick={() => setGloss(glossary.filter((_, j) => j !== i))}><X size={13}/></button>
                  </div>
                ))}
              </div>
              <Button variant="ghost" size="sm" onClick={() => setGloss([...glossary, { original: "", translation: "" }])}><Plus size={14}/> Adicionar termo</Button>
            </>}
          </section>
        </div>

        <section className="dash-card">
          <div className="dash-gallery-head">
            <h2>Páginas</h2>
            <div className="dash-tabs">
              {([["all", "Todas"], ["todo", "Pendentes"], ["done", "Prontas"], ["error", "Revisar"]] as const).map(([k, l]) => <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>{l}</button>)}
            </div>
            <div className="dash-row">
              <Button variant={selectMode ? "default" : "ghost"} size="sm" onClick={() => { setSelectMode((v) => !v); if (selectMode) setSelected(new Set()); }} disabled={!items.length}><CheckCircle2 size={14}/> {selectMode ? "Concluir seleção" : "Selecionar"}</Button>
              <Button variant="ghost" size="sm" onClick={() => setSelected(selected.size === items.length ? new Set() : new Set(items.map((i) => i.id)))} disabled={!items.length}>{selected.size === items.length && items.length ? "Desmarcar" : "Selecionar tudo"}</Button>
              <Button variant="ghost" size="sm" onClick={sortByName} disabled={!items.length}><ArrowDownAZ size={14}/> Ordenar</Button>
              <Button variant="ghost" size="sm" onClick={removeSelected} disabled={!selected.size}><Trash2 size={14}/> Remover</Button>
            </div>
          </div>
          {status && <p className="dash-status">{status}{status.includes("créditos de IA acabaram") && <> <Button variant="link" size="sm" onClick={() => setAiOpen(true)}>Ver conta de IA</Button></>}</p>}
          {visible.length === 0 ? <div className="dash-empty">{items.length ? "Nada neste filtro." : <><strong>Nenhuma página ainda</strong><span>Cole links ou envie imagens do computador para começar.</span></>}</div> : (
            <ul className={`dash-pages ${selectMode ? "selecting" : ""}`}>
              {visible.map((item) => { const idx = items.indexOf(item); return (
                <li key={item.id} draggable onDragStart={() => setDragId(item.id)} onDragOver={(e) => e.preventDefault()} onDrop={() => dropOn(item.id)} className={`${dragId === item.id ? "drag" : ""} ${selected.has(item.id) ? "sel" : ""}`}>
                  <button className="dash-thumb" onClick={(e) => selectMode ? pick(item.id, e.shiftKey) : setEditingId(item.id)} aria-label={selectMode ? `Selecionar página ${idx + 1}` : `Editar página ${idx + 1}`}><img src={item.dataUrl ?? item.url} alt={`Página ${idx + 1}`} loading="lazy"/></button>
                  <input type="checkbox" className="dash-pick" aria-label="Selecionar página" checked={selected.has(item.id)} onChange={() => {}} onClick={(e) => pick(item.id, e.shiftKey)}/>
                  <span className="dash-num">{idx + 1}</span>
                  {item.processState && <span className={`process-badge process-${item.processState}`}>{item.processState === "waiting" ? "na fila" : item.processState === "processing" ? "traduzindo" : item.processState === "done" ? "pronta" : "revisar"}</span>}
                  {item.edited && item.processState !== "done" && <span className="process-badge process-done">editada</span>}
                  {item.preview && <div className="preview-label">IA desenhando…</div>}
                  <div className="dash-page-bar">
                    <button aria-label="Mover para trás" onClick={() => move(item.id, -1)}>←</button>
                    <button aria-label="Mover para frente" onClick={() => move(item.id, 1)}>→</button>
                    {item.original && <button aria-label="Voltar ao original" title="Voltar ao original" onClick={() => revertPage(item.id)}><RotateCcw size={12}/></button>}
                    <button aria-label="Remover página" onClick={() => setItems((p) => p.filter((i) => i.id !== item.id))}><Trash2 size={12}/></button>
                  </div>
                  {item.processError && <p className="process-error" title={item.processError}>{item.processError}</p>}
                </li>
              ); })}
            </ul>
          )}
        </section>
      </div>

      {(selectMode || selected.size > 0) && !editing && !readerOpen && (
        <div className="dash-selbar" role="toolbar" aria-label="Páginas selecionadas">
          <strong>{selected.size}</strong><span>selecionada(s)</span>
          <Button size="sm" onClick={() => void translateSelected()} disabled={batchBusy || !selected.size}><Sparkles size={14}/> Traduzir</Button>
          <Button size="sm" variant="secondary" onClick={() => void processChapter("selected")} disabled={batchBusy || !selected.size} title="Uma por vez, usando o resumo das páginas anteriores">Em ordem</Button>
          <Button size="sm" variant="ghost" onClick={removeSelected} disabled={!selected.size} aria-label="Remover selecionadas"><Trash2 size={14}/></Button>
          <Button size="sm" variant="ghost" onClick={() => { setSelected(new Set()); setSelectMode(false); }} aria-label="Cancelar seleção"><X size={14}/></Button>
        </div>
      )}
      {showKeys && <div className="dash-modal" role="dialog" aria-label="Atalhos" onClick={() => setShowKeys(false)}><div onClick={(e) => e.stopPropagation()}>
        <h2>Atalhos do editor</h2>
        <dl>{[["V", "Mover objetos"], ["R", "Selecionar região"], ["B", "Pincel"], ["I", "Conta-gotas"], ["T", "Texto"], ["L", "Balão"], ["Ctrl+Z / Ctrl+Y", "Desfazer / refazer"], ["Ctrl+D", "Duplicar objeto"], ["Delete", "Excluir objeto"], ["F", "Preencher região com a cor"], ["Setas", "Mover objeto (Shift = 10px)"], ["+ / −", "Zoom"], ["PageUp / PageDown", "Página anterior / próxima"], ["Ctrl+S", "Salvar"], ["Esc", "Fechar"]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <Button onClick={() => setShowKeys(false)}>Entendi</Button>
      </div></div>}

      {readerOpen && <ReaderMode items={items} onClose={() => !editingId && setReaderOpen(false)} onEdit={(id) => setEditingId(id)}/>}
      {editing && (
        <ImageEditor
          key={editing.id}
          src={editing.dataUrl ?? editing.url}
          initialContext={fullContext}
          chapterItems={items}
          activeId={editing.id}
          onSelectPage={(id, dataUrl) => {
            updateItem(editing.id, { dataUrl, edited: true });
            setEditingId(id);
          }}
          automation={{
            busy: batchBusy,
            current: batchCurrent,
            total: items.length,
            hasErrors: stats.error > 0,
      phase: batchPhase || undefined,
            onStart: () => void processChapter(),
            onPause: () => { stopRequested.current = true; },
            onRetry: () => void processChapter("failed"),
          }}
          page={{ index: items.findIndex((i) => i.id === editing.id), total: items.length }}
          onNavigate={(delta, dataUrl) => {
            const idx = items.findIndex((i) => i.id === editing.id);
            updateItem(editing.id, { dataUrl, edited: true });
            const next = items[idx + delta];
            if (next) setEditingId(next.id);
          }}
          onClose={() => setEditingId(null)}
          onSave={(dataUrl) => { updateItem(editing.id, { dataUrl, edited: true }); setEditingId(null); setStatus("Página salva."); }}
        />
      )}
    </main>
  );
}
