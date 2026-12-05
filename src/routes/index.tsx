import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { importFromApi } from "@/lib/api-import.functions";
import { extractImages } from "@/lib/api-import";
import { zipSync, type Zippable } from "fflate";
import { Button } from "@/components/ui/button";
import { Menu, Download, Languages, BookText, ListChecks, ArrowDownAZ, BookOpen, CopyPlus, RotateCcw, Search, CheckCircle2, CircleStop, FileArchive, FileText, FolderOpen, Images, Keyboard, Link2, Pencil, Play, Plus, RefreshCw, Sparkles, Trash2, TriangleAlert, Upload, X } from "lucide-react";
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
  const [view, setView] = useState<"pages" | "translate" | "glossary">("pages");
  const [fileHover, setFileHover] = useState(false);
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

  /** Accepts images and comic archives (.cbz / .zip): archive pages are unpacked in the browser in natural order. */
  async function addFiles(files: FileList | File[] | null) {
    const all = Array.from(files ?? []);
    const isArchive = (f: File) => /\.(cbz|zip)$/i.test(f.name) || /zip/.test(f.type);
    const images = all.filter((f) => f.type.startsWith("image/") || IMG_RE.test(f.name));
    const archives = all.filter(isArchive);
    if (!images.length && !archives.length) return setStatus("Escolha imagens ou um arquivo .cbz / .zip.");
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true });
    const toDataUrl = (blob: Blob) => new Promise<string>((ok, fail) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.onerror = () => fail(fr.error); fr.readAsDataURL(blob); });
    const mimeOf = (name: string) => { const e = name.split(".").pop()?.toLowerCase(); return e === "png" ? "image/png" : e === "webp" ? "image/webp" : e === "gif" ? "image/gif" : e === "avif" ? "image/avif" : e === "bmp" ? "image/bmp" : "image/jpeg"; };
    try {
      const next: Item[] = [];
      let title = "";
      for (const f of archives.sort(byName)) {
        setStatus(`Abrindo ${f.name}…`);
        const { unzip } = await import("fflate");
        const entries = await new Promise<Record<string, Uint8Array>>((ok, fail) => {
          void f.arrayBuffer().then((buf) => unzip(new Uint8Array(buf), {
            // Skip folders, macOS junk and anything that is not a page image (ComicInfo.xml is read for the title).
            filter: (e) => !e.name.endsWith("/") && !/(^|\/)(__MACOSX|\.)/.test(e.name) && (IMG_RE.test(e.name) || /comicinfo\.xml$/i.test(e.name)),
          }, (err, data) => err ? fail(err) : ok(data)), fail);
        });
        const info = Object.entries(entries).find(([n]) => /comicinfo\.xml$/i.test(n));
        if (info && !title) {
          const xml = new TextDecoder().decode(info[1]);
          const tag = (t: string) => xml.match(new RegExp(`<${t}>([^<]*)</${t}>`, "i"))?.[1]?.trim() ?? "";
          const series = tag("Series"), num = tag("Number"), name = tag("Title");
          title = [series, num !== "" ? `Cap. ${num}` : "", name].filter(Boolean).join(" — ");
        }
        const pages = Object.entries(entries).filter(([n]) => IMG_RE.test(n)).map(([name, bytes]) => ({ name, bytes })).sort(byName);
        if (!pages.length) { setStatus(`${f.name} não tem imagens.`); continue; }
        for (const pg of pages) next.push({ id: uid(), url: `${f.name}/${pg.name}`, dataUrl: await toDataUrl(new Blob([pg.bytes as BlobPart], { type: mimeOf(pg.name) })) });
      }
      for (const f of images.sort(byName)) next.push({ id: uid(), url: f.name, dataUrl: await toDataUrl(f) });
      setItems((p) => [...p, ...next]);
      if (title && project && (!project.items.length || /^Capítulo \d+$/.test(project.name))) {
        const series = title.split(" — ")[0] ?? "";
        setProject((p) => p ? { ...p, name: title.replace(`${series} — `, "") || title, work: p.work || series } : p);
      }
      setStatus(`${next.length} página(s) adicionada(s)${archives.length ? ` de ${archives.map((a) => a.name).join(", ")}` : ""}.`);
    } catch (e) {
      setStatus(`Não foi possível abrir o arquivo${e instanceof Error && e.message ? `: ${e.message}` : "."} Confira se é um .cbz/.zip válido (.cbr/RAR não é suportado).`);
    }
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
  if (!project) return <main className="ws-loading">Carregando projetos…</main>;

  const counts = {
    all: items.length,
    todo: items.filter((i) => !i.edited && i.processState !== "done").length,
    done: items.filter((i) => i.processState === "done" || i.edited).length,
    error: stats.error,
  };
  const libraryOnly = libraryFonts.filter((f) => !comicFonts.includes(f));
  const groups = Object.entries(projects.filter((p) => `${p.name} ${p.work}`.toLowerCase().includes(search.toLowerCase())).reduce<Record<string, Project[]>>((g, p) => { (g[p.work || "Sem obra"] ??= []).push(p); return g; }, {}));
  const progressOf = (p: Project) => p.items.length ? Math.round((p.items.filter((i) => i.processState === "done" || i.edited).length / p.items.length) * 100) : 0;
  const onFilesDrop = (e: DragEvent) => { if (e.dataTransfer.files.length) { e.preventDefault(); setFileHover(false); void addFiles(e.dataTransfer.files); } };

  return (
    <div className="ws" data-view={view}>
      {/* Barra do celular */}
      <div className="ws-topbar">
        <button className="ws-iconbtn" aria-label="Abrir capítulos" onClick={() => setSideOpen(true)}><Menu size={20}/></button>
        <span className="ws-logo"><b>Z</b>ZipShot</span>
        <button className="ws-iconbtn" aria-label="Conta de IA" onClick={() => setAiOpen(true)}><Sparkles size={18}/></button>
      </div>
      {sideOpen && <div className="ws-backdrop" onClick={() => setSideOpen(false)}/>}

      {/* Lateral: capítulos */}
      <aside className={`ws-side ${sideOpen ? "open" : ""}`}>
        <div className="ws-side-head">
          <span className="ws-logo"><b>Z</b>ZipShot <em>Studio</em></span>
          <button className="ws-iconbtn ws-only-mobile" aria-label="Fechar" onClick={() => setSideOpen(false)}><X size={18}/></button>
        </div>
        <div className="ws-side-actions">
          <Button className="flex-1" onClick={() => { createProject(); setSideOpen(false); }}><Plus size={16}/> Novo capítulo</Button>
          <Button variant="secondary" size="icon" aria-label="Duplicar capítulo" title="Duplicar capítulo" onClick={duplicateProject}><CopyPlus size={16}/></Button>
        </div>
        <label className="ws-search"><Search size={14}/><input aria-label="Buscar capítulos" placeholder="Buscar obra ou capítulo" value={search} onChange={(e) => setSearch(e.target.value)}/></label>
        <nav className="ws-projects" aria-label="Capítulos">
          {groups.length === 0 && <p className="ws-muted ws-pad">Nada encontrado.</p>}
          {groups.map(([work, list]) => (
            <div key={work} className="ws-group">
              <p className="ws-group-title"><span>{work}</span><small>{list.length}</small></p>
              {list.map((p) => (
                <div key={p.id} className={`ws-project ${p.id === project.id ? "active" : ""}`}>
                  <button className="ws-project-main" onClick={() => { setProject(p); setSelected(new Set()); setSideOpen(false); }}>
                    <strong>{p.name || "Sem nome"}</strong>
                    <small>{p.items.length} pág. · {new Date(p.updatedAt).toLocaleDateString("pt-BR")}</small>
                    <span className="ws-mini-bar"><i style={{ width: `${progressOf(p)}%` }}/></span>
                  </button>
                  <button aria-label="Excluir capítulo" className="ws-project-del" onClick={() => void removeProject(p.id)}><Trash2 size={14}/></button>
                </div>
              ))}
            </div>
          ))}
        </nav>
        <div className="ws-side-foot">
          <button onClick={() => setAiOpen(true)}><Sparkles size={15}/> Conta de IA</button>
          <button onClick={() => setShowKeys(true)}><Keyboard size={15}/> Atalhos</button>
        </div>
      </aside>
      <AiAccountDialog open={aiOpen} onOpenChange={setAiOpen}/>

      <main className="ws-main">
        {/* Cabeçalho do capítulo */}
        <header className="ws-header">
          <div className="ws-heading">
            <input aria-label="Nome da obra" className="ws-work" placeholder="Nome da obra" value={project.work} onChange={(e) => setProject({ ...project, work: e.target.value })}/>
            <input aria-label="Nome do capítulo" className="ws-title" value={project.name} onChange={(e) => setProject({ ...project, name: e.target.value })}/>
            <div className="ws-progress" title={`${pct}% pronto`}>
              <span className="ws-bar"><i style={{ width: `${pct}%` }}/></span>
              <span className="ws-progress-text"><b>{counts.done}</b>/{items.length} prontas{stats.error ? <> · <em>{stats.error} para revisar</em></> : null}</span>
            </div>
          </div>
          <div className="ws-actions">
            <Button variant="outline" onClick={() => setReaderOpen(true)} disabled={!items.length}><BookOpen size={16}/> Ler</Button>
            <div className="ws-export" role="group" aria-label="Exportar">
              <span><Download size={14}/></span>
              <button onClick={() => void exportArchive("zip")} disabled={!items.length || !!busy}>{busy === "zip" ? "…" : "ZIP"}</button>
              <button onClick={() => void exportArchive("cbz")} disabled={!items.length || !!busy}>{busy === "cbz" ? "…" : "CBZ"}</button>
              <button onClick={() => void exportPdf()} disabled={!items.length || !!busy}>{busy === "pdf" ? "…" : "PDF"}</button>
            </div>
            {batchBusy
              ? <Button variant="destructive" onClick={() => { stopRequested.current = true; }}><CircleStop size={16}/> Pausar</Button>
              : <Button onClick={() => void processChapter()} disabled={!items.length}><Play size={16}/> Traduzir capítulo</Button>}
          </div>
        </header>

        {batchBusy && (
          <div className="ws-running" role="status">
            <span className="ws-bar"><i style={{ width: `${Math.max(3, (batchCurrent / (batchTotal || items.length)) * 100)}%` }}/></span>
            <span>{batchPhase || (batchTotal && batchTotal !== items.length ? `${batchCurrent} de ${batchTotal} selecionadas` : `Página ${batchCurrent} de ${items.length}`)}</span>
          </div>
        )}
        {status && <p className="ws-status">{status}{status.includes("créditos de IA acabaram") && <> <Button variant="link" size="sm" onClick={() => setAiOpen(true)}>Ver conta de IA</Button></>}<button aria-label="Fechar aviso" onClick={() => setStatus(null)}><X size={13}/></button></p>}

        {/* Abas no celular */}
        <nav className="ws-viewtabs" aria-label="Seções">
          {([["pages", "Páginas", Images], ["translate", "Tradução", Languages], ["glossary", "Glossário", BookText]] as const).map(([k, label, Icon]) => (
            <button key={k} className={view === k ? "on" : ""} onClick={() => setView(k)}><Icon size={15}/> {label}</button>
          ))}
        </nav>

        <div className="ws-body">
          {/* Páginas */}
          <section className="ws-panel ws-pages" onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setFileHover(true); } }} onDragLeave={() => setFileHover(false)} onDrop={onFilesDrop} data-hover={fileHover || undefined}>
            <div className="ws-import">
              <Link2 size={16} className="ws-import-icon"/>
              <textarea value={raw} onChange={(e) => setRaw(e.target.value)} rows={1} placeholder="Cole links de imagens, link de API ou JSON…" onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void add(); }}/>
              <Button size="sm" onClick={() => void add()} disabled={!parsed.length && !/^[[{]/.test(raw.trim())}><Plus size={15}/> Adicionar{parsed.length ? ` (${parsed.length})` : ""}</Button>
              <label className="ws-upload" title="Enviar imagens ou arquivo .cbz / .zip"><Upload size={15}/><span>Enviar</span><input type="file" accept="image/*,.cbz,.zip,application/zip,application/vnd.comicbook+zip" multiple className="hidden" onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }}/></label>
              <label className="ws-check" title="Ignorar links que não são imagens"><input type="checkbox" checked={onlyImages} onChange={(e) => setOnlyImages(e.target.checked)}/> Só imagens</label>
            </div>

            <div className="ws-toolbar">
              <div className="ws-filters">
                {([["all", "Todas"], ["todo", "Pendentes"], ["done", "Prontas"], ["error", "Revisar"]] as const).map(([k, l]) => (
                  <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>{l} <small>{counts[k]}</small></button>
                ))}
              </div>
              <div className="ws-tools">
                <Button variant={selectMode ? "default" : "ghost"} size="sm" onClick={() => { setSelectMode((v) => !v); if (selectMode) setSelected(new Set()); }} disabled={!items.length}><ListChecks size={15}/> {selectMode ? "Concluir" : "Selecionar"}</Button>
                {selectMode && <Button variant="ghost" size="sm" onClick={() => setSelected(selected.size === items.length ? new Set() : new Set(items.map((i) => i.id)))}>{selected.size === items.length ? "Nenhuma" : "Todas"}</Button>}
                <Button variant="ghost" size="sm" onClick={sortByName} disabled={!items.length} title="Ordenar por nome"><ArrowDownAZ size={15}/></Button>
              </div>
            </div>

            {visible.length === 0 ? (
              <label className="ws-empty">
                {items.length ? <span>Nenhuma página neste filtro.</span> : <>
                  <span className="ws-empty-icon"><Upload size={22}/></span>
                  <strong>Arraste imagens ou um .cbz aqui</strong>
                  <span>ou toque para escolher do aparelho. Também dá para colar links acima.</span>
                  <input type="file" accept="image/*,.cbz,.zip,application/zip,application/vnd.comicbook+zip" multiple className="hidden" onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }}/>
                </>}
              </label>
            ) : (
              <ul className={`ws-grid ${selectMode ? "selecting" : ""}`}>
                {visible.map((item) => { const idx = items.indexOf(item); const state = item.processState ?? (item.edited ? "done" : undefined); return (
                  <li key={item.id} draggable={!selectMode} onDragStart={() => setDragId(item.id)} onDragOver={(e) => e.preventDefault()} onDrop={() => dropOn(item.id)} className={`ws-card ${dragId === item.id ? "drag" : ""} ${selected.has(item.id) ? "sel" : ""} ${state ? `is-${state}` : ""}`}>
                    <button className="ws-thumb" onClick={(e) => selectMode ? pick(item.id, e.shiftKey) : setEditingId(item.id)} aria-label={selectMode ? `Selecionar página ${idx + 1}` : `Editar página ${idx + 1}`}>
                      <img src={item.dataUrl ?? item.url} alt={`Página ${idx + 1}`} loading="lazy"/>
                      {item.preview && <span className="ws-thumb-overlay">IA desenhando…</span>}
                      {item.processState === "processing" && <span className="ws-thumb-overlay"><RefreshCw size={18} className="animate-spin"/></span>}
                    </button>
                    <input type="checkbox" className="ws-pick" aria-label={`Selecionar página ${idx + 1}`} checked={selected.has(item.id)} onChange={() => {}} onClick={(e) => pick(item.id, e.shiftKey)}/>
                    <div className="ws-card-foot">
                      <span className="ws-num">{idx + 1}</span>
                      {state && <span className={`ws-chip ${state}`}>{state === "waiting" ? "Na fila" : state === "processing" ? "Traduzindo" : state === "done" ? (item.processState === "done" ? "Pronta" : "Editada") : "Revisar"}</span>}
                      <span className="ws-card-tools">
                        <button aria-label="Mover para trás" onClick={() => move(item.id, -1)}>‹</button>
                        <button aria-label="Mover para frente" onClick={() => move(item.id, 1)}>›</button>
                        {item.original && <button aria-label="Voltar ao original" title="Voltar ao original" onClick={() => revertPage(item.id)}><RotateCcw size={12}/></button>}
                        <button aria-label="Remover página" onClick={() => setItems((p) => p.filter((i) => i.id !== item.id))}><Trash2 size={12}/></button>
                      </span>
                    </div>
                    {item.processError && <p className="ws-card-error" title={item.processError}>{item.processError}</p>}
                  </li>
                ); })}
              </ul>
            )}
          </section>

          {/* Painel de tradução */}
          <aside className="ws-inspector">
            <section className="ws-panel ws-translate">
              <h3><Languages size={16}/> Tradução com IA</h3>
              <label className="ws-field">Contexto da cena
                <textarea aria-label="Contexto do capítulo" value={project.context} onChange={(e) => setProject({ ...project, context: e.target.value })} rows={4} placeholder="Quem fala, personalidade, tom, gírias…"/>
              </label>
              <label className="ws-field">Fonte das falas
                <select aria-label="Fonte da tradução automática" value={project.font || "Comic Neue"} style={{ fontFamily: project.font || "Comic Neue" }} onChange={(e) => setProject({ ...project, font: e.target.value })}>
                  <optgroup label="Padrão">{comicFonts.map((f) => <option key={f} value={f}>{f}</option>)}</optgroup>
                  {libraryOnly.length > 0 && <optgroup label="Biblioteca (baixadas)">{libraryOnly.map((f) => <option key={f} value={f}>{f}</option>)}</optgroup>}
                  {project.font && !comicFonts.includes(project.font) && !libraryFonts.includes(project.font) && <option value={project.font}>{project.font}</option>}
                </select>
              </label>
              <label className="ws-switch"><input type="checkbox" checked={project.autoFont !== false} onChange={(e) => setProject({ ...project, autoFont: e.target.checked, detectedFont: e.target.checked ? undefined : project.detectedFont })}/><span>Detectar a fonte dos balões</span></label>
              {project.detectedFont && <p className="ws-muted">Original: <b>{project.detectedFont}</b> · <button type="button" className="ws-link" onClick={() => setProject({ ...project, detectedFont: undefined })}>detectar de novo</button></p>}
              <div className="ws-translate-actions">
                <Button variant="secondary" onClick={() => { setSelectMode(true); setView("pages"); }} disabled={batchBusy || !items.length}><ListChecks size={15}/> Escolher páginas</Button>
                <Button variant="ghost" onClick={() => void processChapter("failed")} disabled={batchBusy || !stats.error}><RefreshCw size={15}/> Refazer falhas ({stats.error})</Button>
              </div>
            </section>

            <section className="ws-panel ws-glossary">
              <h3><BookText size={16}/> Glossário {project.work && <small>{project.work}</small>}</h3>
              {!project.work ? <p className="ws-muted">Dê um nome à obra (acima do título) para guardar termos que valem em todos os capítulos.</p> : <>
                {glossary.length === 0 && <p className="ws-muted">Nenhum termo ainda. Ex.: nomes, golpes, títulos.</p>}
                <div className="ws-gloss-list">
                  {glossary.map((g, i) => (
                    <div key={i} className="ws-gloss-row">
                      <input aria-label="Termo original" value={g.original} placeholder="Original" onChange={(e) => setGloss(glossary.map((x, j) => j === i ? { ...x, original: e.target.value } : x))}/>
                      <input aria-label="Tradução" value={g.translation} placeholder="Tradução" onChange={(e) => setGloss(glossary.map((x, j) => j === i ? { ...x, translation: e.target.value } : x))}/>
                      <button aria-label="Remover termo" onClick={() => setGloss(glossary.filter((_, j) => j !== i))}><X size={14}/></button>
                    </div>
                  ))}
                </div>
                <Button variant="ghost" size="sm" onClick={() => setGloss([...glossary, { original: "", translation: "" }])}><Plus size={14}/> Adicionar termo</Button>
              </>}
            </section>
          </aside>
        </div>
      </main>

      {(selectMode || selected.size > 0) && !editing && !readerOpen && (
        <div className="ws-selbar" role="toolbar" aria-label="Páginas selecionadas">
          <strong>{selected.size}</strong><span>selecionada(s)</span>
          <Button size="sm" onClick={() => void translateSelected()} disabled={batchBusy || !selected.size}><Sparkles size={14}/> Traduzir</Button>
          <Button size="sm" variant="secondary" onClick={() => void processChapter("selected")} disabled={batchBusy || !selected.size} title="Uma por vez, usando o resumo das páginas anteriores">Em ordem</Button>
          <Button size="sm" variant="ghost" onClick={removeSelected} disabled={!selected.size} aria-label="Remover selecionadas"><Trash2 size={14}/></Button>
          <Button size="sm" variant="ghost" onClick={() => { setSelected(new Set()); setSelectMode(false); }} aria-label="Cancelar seleção"><X size={14}/></Button>
        </div>
      )}
      {showKeys && <div className="ws-modal" role="dialog" aria-label="Atalhos" onClick={() => setShowKeys(false)}><div onClick={(e) => e.stopPropagation()}>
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
    </div>
  );
}
