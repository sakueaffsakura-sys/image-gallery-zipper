import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { buildZip } from "@/lib/zip.functions";
import { Button } from "@/components/ui/button";
import { ArrowDownAZ, BookOpen, CheckCircle2, CircleStop, FileArchive, FileText, FolderOpen, Images, Keyboard, Link2, Pencil, Play, Plus, RefreshCw, Sparkles, Trash2, TriangleAlert, Upload, X } from "lucide-react";
import { ImageEditor } from "@/components/ImageEditor";
import { ReaderMode } from "@/components/ReaderMode";
import { fetchImageData } from "@/lib/image.functions";
import { analyzeChapter, type ChapterScript } from "@/lib/translate.functions";
import { streamImage } from "@/lib/stream-image";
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
  const [filter, setFilter] = useState<"all" | "todo" | "done" | "error">("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showKeys, setShowKeys] = useState(false);
  const stopRequested = useRef(false);
  const zip = useServerFn(buildZip);
  const loadImage = useServerFn(fetchImageData);
  const runAnalyzeChapter = useServerFn(analyzeChapter);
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

  function add() {
    const list = onlyImages ? parsed.filter((u) => IMG_RE.test(u)) : parsed;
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
  function dataUrlFile(dataUrl: string, name: string) {
    const [header, encoded = ""] = dataUrl.split(",");
    const type = header?.match(/data:([^;]+)/)?.[1] ?? "image/png";
    const bin = atob(encoded); const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], name, { type });
  }
  const updateItem = (id: string, patch: Partial<Item>) => setItems((c) => c.map((i) => (i.id === id ? { ...i, ...patch } : i)));

  async function shrink(dataUrl: string) {
    const img = new Image(); img.src = dataUrl; await img.decode();
    const scale = Math.min(1, 900 / img.width, 2400 / img.height);
    const c = document.createElement("canvas"); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.75);
  }

  async function analyzeAll(): Promise<Map<string, ChapterScript["pages"][number]["lines"]>> {
    const map = new Map<string, ChapterScript["pages"][number]["lines"]>();
    let previous = "";
    const BATCH = 30, OVERLAP = 1;
    for (let start = 0; start < items.length; start += BATCH - OVERLAP) {
      if (stopRequested.current) break;
      const slice = items.slice(start, start + BATCH);
      const msg = `Lendo capítulo inteiro: páginas ${start + 1}–${start + slice.length} de ${items.length}`; setStatus(msg + "…"); setBatchPhase(msg);
      const images = await Promise.all(slice.map(async (i) => shrink(await sourceDataUrl(i))));
      const res = await runAnalyzeChapter({ data: { images, startPage: start + 1, context: fullContext, previous } });
      for (const pg of res.pages) { const it = items[pg.page - 1]; if (it && (!map.has(it.id) || pg.page - 1 >= start + OVERLAP || start === 0)) map.set(it.id, pg.lines); }
      previous = res.summary.slice(0, 5000);
      if (start + BATCH >= items.length) break;
    }
    return map;
  }

  async function processOne(item: Item, position: number, lines?: ChapterScript["pages"][number]["lines"]) {
    if (lines && lines.length === 0) { updateItem(item.id, { processState: "done", processError: undefined, preview: false }); return; }
    updateItem(item.id, { processState: "processing", processError: undefined, preview: false });
    setBatchCurrent(position + 1);
    try {
      const script = lines?.map((l, n) => `${n + 1}. "${l.original}" → "${l.translation}"${l.continues ? " (frase continua na próxima página; mantenha o corte no mesmo ponto)" : ""}`).join("\n");
      const form = new FormData();
      form.append("image", dataUrlFile(await sourceDataUrl(item), `pagina-${position + 1}.png`));
      form.append("prompt", `Edite esta página de mangá, manhwa ou quadrinho para português brasileiro. Traduza SOMENTE falas, pensamentos e narração dentro de balões e caixas de texto. NÃO altere onomatopeias, efeitos sonoros, placas, logos ou qualquer outro texto desenhado na arte — mantenha-os exatamente como estão. Remova apenas a escrita original dos balões, reconstrua o fundo do balão com as cores e texturas corretas e escreva a tradução no mesmo lugar, preservando alinhamento, tamanho, cor, peso e estilo tipográfico, ajustando para caber sem cortar. Balões cortados na borda superior ou inferior da página continuam em outra página: mantenha o corte no mesmo ponto. Mantenha todo o resto da imagem idêntico; não adicione elementos. ${script ? `Use exatamente esta tradução, já revisada com o capítulo inteiro, em ordem de leitura:\n${script}` : "Traduza de forma natural."} ${fullContext ? `\nContexto e glossário: ${fullContext}` : ""}`);
      await streamImage("/api/edit-page", form, (dataUrl, final) => updateItem(item.id, { dataUrl, edited: final, processState: final ? "done" : "processing", preview: !final }));
    } catch (e) {
      updateItem(item.id, { processState: "error", processError: e instanceof Error ? e.message : "Não foi possível processar esta página.", preview: false });
    }
  }

  async function processChapter(mode: "all" | "failed" | "selected" = "all") {
    if (!items.length || batchBusy) return;
    stopRequested.current = false;
    setBatchBusy(true);
    const queue = items.filter((i) => mode === "failed" ? i.processState === "error" : mode === "selected" ? selected.has(i.id) : i.processState !== "done");
    let scripts: Map<string, ChapterScript["pages"][number]["lines"]> | undefined;
    try { scripts = await analyzeAll(); }
    catch (e) { setStatus(`Leitura do capítulo falhou (${e instanceof Error ? e.message : "erro"}); traduzindo página por página.`); }
    setBatchPhase("");
    setStatus(`Automação iniciada para ${queue.length} página(s).`);
    for (const item of queue) {
      if (stopRequested.current) break;
      await processOne(item, items.findIndex((c) => c.id === item.id), scripts?.get(item.id));
    }
    setBatchBusy(false);
    setStatus(stopRequested.current ? "Automação pausada. O progresso foi mantido." : "Automação concluída. Revise as páginas no modo leitura.");
  }

  function move(id: string, dir: number) {
    setItems((prev) => { const a = prev.findIndex((i) => i.id === id), b = a + dir; if (a < 0 || b < 0 || b >= prev.length) return prev; const c = [...prev]; const [it] = c.splice(a, 1); if (it) c.splice(b, 0, it); return c; });
  }
  function dropOn(targetId: string) {
    if (!dragId || dragId === targetId) return;
    setItems((prev) => { const a = prev.findIndex((i) => i.id === dragId), b = prev.findIndex((i) => i.id === targetId); if (a < 0 || b < 0) return prev; const c = [...prev]; const [it] = c.splice(a, 1); if (it) c.splice(b, 0, it); return c; });
    setDragId(null);
  }
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  function removeSelected() { setItems((p) => p.filter((i) => !selected.has(i.id))); setSelected(new Set()); }
  function sortByName() { setItems((p) => [...p].sort((a, b) => a.url.localeCompare(b.url, undefined, { numeric: true }))); }

  const fileBase = (project?.name || "capitulo").replace(/[^\p{L}\p{N}\- ]/gu, "").trim().replace(/\s+/g, "-") || "capitulo";
  function saveBlob(blob: Blob, name: string) { const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }

  async function exportArchive(ext: "zip" | "cbz") {
    if (!items.length) return;
    setBusy(ext); setStatus("Compactando…");
    try {
      const res = await zip({ data: { items: items.map((i) => ({ url: i.url, dataUrl: i.dataUrl })) } });
      if (!res.base64) return setStatus("Nenhuma imagem pôde ser baixada.");
      saveBlob(new Blob([Uint8Array.from(atob(res.base64), (c) => c.charCodeAt(0))], { type: "application/zip" }), `${fileBase}.${ext}`);
      setStatus(`${ext.toUpperCase()} pronto com ${res.count} página(s)${res.failed.length ? ` · ${res.failed.length} falharam` : ""}.`);
    } catch { setStatus("Falha ao gerar o arquivo. Tente novamente."); }
    finally { setBusy(""); }
  }

  async function exportPdf() {
    if (!items.length) return;
    setBusy("pdf");
    try {
      const { jsPDF } = await import("jspdf");
      let pdf: InstanceType<typeof jsPDF> | null = null;
      for (let i = 0; i < items.length; i++) {
        setStatus(`Montando PDF: página ${i + 1} de ${items.length}…`);
        const item = items[i]; if (!item) continue;
        const url = await sourceDataUrl(item);
        const img = new Image(); img.src = url; await img.decode();
        const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; c.getContext("2d")?.drawImage(img, 0, 0);
        const jpg = c.toDataURL("image/jpeg", 0.9);
        const o = img.width > img.height ? "l" : "p";
        if (!pdf) pdf = new jsPDF({ orientation: o, unit: "px", format: [img.width, img.height], hotfixes: ["px_scaling"] });
        else pdf.addPage([img.width, img.height], o);
        pdf.addImage(jpg, "JPEG", 0, 0, img.width, img.height);
      }
      if (pdf) saveBlob(pdf.output("blob"), `${fileBase}.pdf`);
      setStatus("PDF pronto.");
    } catch { setStatus("Falha ao gerar o PDF."); }
    finally { setBusy(""); }
  }

  function createProject() { const p = newProject(`Capítulo ${projects.length + 1}`); p.work = project?.work ?? ""; setProjects((l) => [p, ...l]); setProject(p); setSelected(new Set()); }
  async function removeProject(id: string) {
    if (!confirm("Excluir este projeto e todas as páginas dele?")) return;
    await deleteProject(id);
    const rest = projects.filter((p) => p.id !== id);
    if (!rest.length) rest.push(newProject("Capítulo 1"));
    setProjects(rest);
    if (project?.id === id) setProject(rest[0] ?? null);
  }
  function setGloss(list: GlossaryEntry[]) { setGlossary(list); if (project?.work) void saveGlossary(project.work, list); }

  const pct = items.length ? Math.round(((stats.done + stats.edited) / 2 / items.length) * 100) : 0;
  if (!project) return <main className="dash-loading">Carregando projetos…</main>;

  return (
    <main className="dash">
      <aside className="dash-side">
        <div className="dash-brand"><span>ZIPSHOT</span><em>STUDIO</em></div>
        <Button className="w-full" onClick={createProject}><Plus size={16}/> Novo capítulo</Button>
        <p className="dash-label">Projetos salvos</p>
        <ul className="dash-projects">
          {projects.map((p) => (
            <li key={p.id} className={p.id === project.id ? "active" : ""}>
              <button onClick={() => { setProject(p); setSelected(new Set()); }}>
                <FolderOpen size={14}/><span><strong>{p.name || "Sem nome"}</strong><small>{p.work || "Sem obra"} · {p.items.length} pág.</small></span>
              </button>
              <button aria-label="Excluir projeto" className="dash-del" onClick={() => void removeProject(p.id)}><Trash2 size={13}/></button>
            </li>
          ))}
        </ul>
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
            <textarea value={raw} onChange={(e) => setRaw(e.target.value)} rows={3} placeholder="Cole aqui os links das imagens…"/>
            <div className="dash-row">
              <Button onClick={add} disabled={!parsed.length}><Plus size={16}/> Adicionar {parsed.length ? `(${parsed.length})` : ""}</Button>
              <label className="dash-file"><Upload size={16}/> Do computador<input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }}/></label>
              <label className="dash-check"><input type="checkbox" checked={onlyImages} onChange={(e) => setOnlyImages(e.target.checked)}/> Só imagens</label>
            </div>
          </section>

          <section className="dash-card dash-auto">
            <h2><Sparkles size={16}/> Super automação</h2>
            <textarea aria-label="Contexto do capítulo" value={project.context} onChange={(e) => setProject({ ...project, context: e.target.value })} rows={3} placeholder="Contexto da cena, personalidade dos personagens, tom…"/>
            <div className="dash-row">
              {batchBusy ? <Button variant="destructive" onClick={() => { stopRequested.current = true; }}><CircleStop size={16}/> Pausar</Button> : <Button onClick={() => void processChapter()} disabled={!items.length}><Play size={16}/> Traduzir capítulo</Button>}
              <Button variant="secondary" onClick={() => void processChapter("selected")} disabled={batchBusy || !selected.size}>Só selecionadas ({selected.size})</Button>
              <Button variant="ghost" onClick={() => void processChapter("failed")} disabled={batchBusy || !stats.error}><RefreshCw size={16}/> Falhas</Button>
            </div>
            {batchBusy && <div className="automation-progress" role="status"><div style={{ width: `${Math.max(4, (batchCurrent / items.length) * 100)}%` }}/><span>Página {batchCurrent} de {items.length}</span></div>}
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
              <Button variant="ghost" size="sm" onClick={() => setSelected(selected.size === items.length ? new Set() : new Set(items.map((i) => i.id)))} disabled={!items.length}>{selected.size === items.length && items.length ? "Desmarcar" : "Selecionar tudo"}</Button>
              <Button variant="ghost" size="sm" onClick={sortByName} disabled={!items.length}><ArrowDownAZ size={14}/> Ordenar</Button>
              <Button variant="ghost" size="sm" onClick={removeSelected} disabled={!selected.size}><Trash2 size={14}/> Remover</Button>
            </div>
          </div>
          {status && <p className="dash-status">{status}</p>}
          {visible.length === 0 ? <div className="dash-empty">{items.length ? "Nada neste filtro." : "Adicione páginas por link ou do computador para começar."}</div> : (
            <ul className="dash-pages">
              {visible.map((item) => { const idx = items.indexOf(item); return (
                <li key={item.id} draggable onDragStart={() => setDragId(item.id)} onDragOver={(e) => e.preventDefault()} onDrop={() => dropOn(item.id)} className={`${dragId === item.id ? "drag" : ""} ${selected.has(item.id) ? "sel" : ""}`}>
                  <button className="dash-thumb" onClick={() => setEditingId(item.id)} aria-label={`Editar página ${idx + 1}`}><img src={item.dataUrl ?? item.url} alt={`Página ${idx + 1}`} loading="lazy"/></button>
                  <input type="checkbox" className="dash-pick" aria-label="Selecionar página" checked={selected.has(item.id)} onChange={() => toggle(item.id)}/>
                  <span className="dash-num">{idx + 1}</span>
                  {item.processState && <span className={`process-badge process-${item.processState}`}>{item.processState === "waiting" ? "na fila" : item.processState === "processing" ? "traduzindo" : item.processState === "done" ? "pronta" : "revisar"}</span>}
                  {item.edited && item.processState !== "done" && <span className="process-badge process-done">editada</span>}
                  {item.preview && <div className="preview-label">IA desenhando…</div>}
                  <div className="dash-page-bar">
                    <button aria-label="Mover para trás" onClick={() => move(item.id, -1)}>←</button>
                    <button aria-label="Mover para frente" onClick={() => move(item.id, 1)}>→</button>
                    <button aria-label="Remover página" onClick={() => setItems((p) => p.filter((i) => i.id !== item.id))}><Trash2 size={12}/></button>
                  </div>
                  {item.processError && <p className="process-error" title={item.processError}>{item.processError}</p>}
                </li>
              ); })}
            </ul>
          )}
        </section>
      </div>

      {showKeys && <div className="dash-modal" role="dialog" aria-label="Atalhos" onClick={() => setShowKeys(false)}><div onClick={(e) => e.stopPropagation()}>
        <h2>Atalhos do editor</h2>
        <dl>{[["V", "Mover objetos"], ["R", "Selecionar região"], ["B", "Pincel"], ["I", "Conta-gotas"], ["T", "Texto"], ["L", "Balão"], ["Ctrl+Z / Ctrl+Y", "Desfazer / refazer"], ["Ctrl+D", "Duplicar objeto"], ["Delete", "Excluir objeto"], ["Setas", "Mover objeto (Shift = 10px)"], ["+ / −", "Zoom"], ["PageUp / PageDown", "Página anterior / próxima"], ["Ctrl+S", "Salvar"], ["Esc", "Fechar"]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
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
