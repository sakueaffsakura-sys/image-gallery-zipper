import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useRef, useState } from "react";
import { buildZip } from "@/lib/zip.functions";
import { Button } from "@/components/ui/button";
import { BookOpen, CircleStop, Images, Play, RefreshCw, Sparkles, Upload } from "lucide-react";
import { ImageEditor } from "@/components/ImageEditor";
import { ReaderMode } from "@/components/ReaderMode";
import { fetchImageData } from "@/lib/image.functions";
import { streamImage } from "@/lib/stream-image";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ZipShot Studio — Editor de mangá e manhwa" },
      {
        name: "description",
        content:
          "Cole links de imagens, veja todas em galeria, remova, reordene e baixe tudo em um único arquivo ZIP.",
      },
      { property: "og:title", content: "ZipShot — Galeria de URLs para ZIP" },
      {
        property: "og:description",
        content: "Visualize, reordene, remova e baixe imagens de qualquer link em um ZIP.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

type ProcessState = "waiting" | "processing" | "done" | "error";
type Item = { id: string; url: string; dataUrl?: string; edited?: boolean; processState?: ProcessState; processError?: string | undefined; preview?: boolean };

const IMG_RE = /\.(jpe?g|png|webp|gif|avif|svg|bmp)(\?|$)/i;

function Index() {
  const [raw, setRaw] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [onlyImages, setOnlyImages] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [readerOpen, setReaderOpen] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchCurrent, setBatchCurrent] = useState(0);
  const [batchContext, setBatchContext] = useState("");
  const stopRequested = useRef(false);
  const editing = items.find((i) => i.id === editingId) ?? null;
  const zip = useServerFn(buildZip);
  const loadImage = useServerFn(fetchImageData);

  const parsed = useMemo(
    () =>
      raw
        .split(/\s+/)
        .map((s) => s.trim())
        .filter((s) => /^https?:\/\//i.test(s)),
    [raw],
  );

  function add() {
    const list = onlyImages ? parsed.filter((u) => IMG_RE.test(u)) : parsed;
    const existing = new Set(items.map((i) => i.url));
    const next = list
      .filter((u) => !existing.has(u))
      .map((u, i) => ({ id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`, url: u }));
    setItems((prev) => [...prev, ...next]);
    setStatus(
      next.length
        ? `${next.length} imagem(ns) adicionada(s).`
        : "Nenhum link novo de imagem encontrado.",
    );
  }

  async function addFiles(files: FileList | null) {
    if (!files || !files.length) return;
    const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (!list.length) {
      setStatus("Nenhum arquivo de imagem selecionado.");
      return;
    }
    const read = (f: File) =>
      new Promise<Item>((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () =>
          resolve({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            url: f.name,
            dataUrl: String(fr.result),
          });
        fr.onerror = () => reject(new Error("read"));
        fr.readAsDataURL(f);
      });
    try {
      const next = await Promise.all(list.map(read));
      setItems((prev) => [...prev, ...next]);
      setStatus(`${next.length} imagem(ns) do computador adicionada(s).`);
    } catch {
      setStatus("Não foi possível ler alguns arquivos.");
    }
  }

  function remove(id: string) {
    setItems((prev) => prev.filter((i) => i.id !== id));
  }

  async function sourceDataUrl(item: Item) {
    if (item.dataUrl?.startsWith("data:image/")) return item.dataUrl;
    return (await loadImage({ data: { url: item.url } })).dataUrl;
  }

  function dataUrlFile(dataUrl: string, name: string) {
    const [header, encoded = ""] = dataUrl.split(",");
    const type = header?.match(/data:([^;]+)/)?.[1] ?? "image/png";
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return new File([bytes], name, { type });
  }

  function updateItem(id: string, patch: Partial<Item>) {
    setItems((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));
  }

  async function processOne(item: Item, position: number) {
    updateItem(item.id, { processState: "processing", processError: undefined, preview: false });
    setBatchCurrent(position + 1);
    try {
      const source = await sourceDataUrl(item);
      const form = new FormData();
      form.append("image", dataUrlFile(source, `pagina-${position + 1}.png`));
      form.append("prompt", `Edite esta página completa de mangá, manhwa ou quadrinho para uma edição profissional em português brasileiro. Primeiro identifique visualmente todo texto e sua ordem de leitura. Remova integralmente apenas a escrita original. Reconstrua atrás dela o desenho, cores, texturas, retículas, linhas e sombras, mantendo personagens, enquadramento, balões e todos os demais elementos idênticos. Depois escreva a tradução natural em português brasileiro exatamente nas regiões correspondentes, preservando intenção, emoção, hierarquia, alinhamento, ângulo, tamanho, cor, estilo e aparência tipográfica. Ajuste a redação para caber sem cortar ou sobrepor. Sons e efeitos visuais também devem ser traduzidos e redesenhados no mesmo estilo quando houver espaço; preserve nomes próprios. Não acrescente explicações, assinaturas, marcas ou novos elementos. ${batchContext ? `Contexto e glossário do capítulo: ${batchContext}` : ""}`);
      await streamImage("/api/edit-page", form, (dataUrl, final) => {
        updateItem(item.id, { dataUrl, edited: final, processState: final ? "done" : "processing", preview: !final });
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Não foi possível processar esta página.";
      updateItem(item.id, { processState: "error", processError: message, preview: false });
    }
  }

  async function processChapter(onlyFailed = false) {
    if (!items.length || batchBusy) return;
    stopRequested.current = false;
    setBatchBusy(true);
    const queue = items.filter((item) => onlyFailed ? item.processState === "error" : item.processState !== "done");
    setStatus(`Automação iniciada para ${queue.length} página(s).`);
    for (let index = 0; index < queue.length; index += 1) {
      if (stopRequested.current) break;
      const item = queue[index];
      if (item) await processOne(item, items.findIndex((candidate) => candidate.id === item.id));
    }
    setBatchBusy(false);
    setStatus(stopRequested.current ? "Automação pausada. O progresso foi mantido." : "Automação concluída. Revise as páginas no modo leitura.");
  }

  function move(id: string, dir: -1 | 1) {
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.id === id);
      const to = idx + dir;
      if (idx < 0 || to < 0 || to >= prev.length) return prev;
      const copy = [...prev];
      const [it] = copy.splice(idx, 1);
      if (it) copy.splice(to, 0, it);
      return copy;
    });
  }

  function dropOn(targetId: string) {
    if (!dragId || dragId === targetId) return;
    setItems((prev) => {
      const from = prev.findIndex((i) => i.id === dragId);
      const to = prev.findIndex((i) => i.id === targetId);
      if (from < 0 || to < 0) return prev;
      const copy = [...prev];
      const [it] = copy.splice(from, 1);
      if (it) copy.splice(to, 0, it);
      return copy;
    });
    setDragId(null);
  }

  async function download() {
    if (!items.length) return;
    setBusy(true);
    setStatus("Baixando e compactando…");
    try {
      const res = await zip({
        data: { items: items.map((i) => ({ url: i.url, dataUrl: i.dataUrl })) },
      });
      if (!res.base64) {
        setStatus("Nenhuma imagem pôde ser baixada.");
        return;
      }
      const bytes = Uint8Array.from(atob(res.base64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/zip" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `imagens-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      setStatus(
        `ZIP pronto com ${res.count} imagem(ns)${res.failed.length ? ` · ${res.failed.length} falharam` : ""}.`,
      );
    } catch {
      setStatus("Falha ao gerar o ZIP. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen" style={{ background: "var(--gradient-hero)" }}>
      <div className="mx-auto max-w-6xl px-5 py-10">
        <header className="mb-8">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase text-primary"><Sparkles size={15}/> MANGÁ · MANHWA · COMICS</p>
          <h1 className="mt-2 text-3xl font-bold tracking-normal text-foreground sm:text-4xl">
            ZipShot Studio
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Seu próximo capítulo começa aqui.
          </p>
        </header>

        <section
          className="border-y border-border bg-card/40 py-6"
          style={{ boxShadow: "var(--shadow-panel)" }}
        >
          <label htmlFor="urls" className="text-sm font-medium text-foreground">
            Links das imagens
          </label>
          <textarea
            id="urls"
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            rows={4}
            placeholder="https://exemplo.com/foto1.jpg&#10;https://exemplo.com/foto2.png"
            className="mt-2 w-full resize-y rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring"
          />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button
              onClick={add}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              <Images size={16}/> Adicionar imagens
            </Button>
            <label className="cursor-pointer rounded-lg border border-border bg-secondary px-4 py-2 text-sm font-semibold text-foreground hover:opacity-90">
              <Upload className="inline mr-2" size={16}/> Escolher do computador
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  void addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={onlyImages}
                onChange={(e) => setOnlyImages(e.target.checked)}
                className="size-4 accent-primary"
              />
              Ignorar links que não são imagens
            </label>
            <span className="text-xs text-muted-foreground">
              {parsed.length} link(s) detectado(s)
            </span>
          </div>
        </section>

        <section className="mt-8">
          <div className="automation-panel">
            <div className="automation-copy"><span><Sparkles size={15}/> SUPER AUTOMAÇÃO</span><h2>Traduza o capítulo inteiro</h2><p>A IA limpa, reconstrói e redesenha cada página em português, uma por vez.</p></div>
            <textarea aria-label="Contexto e glossário do capítulo" value={batchContext} onChange={(event) => setBatchContext(event.target.value)} placeholder="Contexto, nomes dos personagens e traduções que devem ser mantidas…" rows={3}/>
            <div className="automation-actions">
              {batchBusy ? <Button variant="destructive" onClick={() => { stopRequested.current = true; }}><CircleStop size={16}/> Pausar após esta página</Button> : <Button onClick={() => void processChapter()} disabled={!items.length}><Play size={16}/> Automatizar capítulo</Button>}
              <Button variant="secondary" onClick={() => void processChapter(true)} disabled={batchBusy || !items.some(item => item.processState === "error")}><RefreshCw size={16}/> Tentar falhas</Button>
              <Button variant="outline" onClick={() => setReaderOpen(true)} disabled={!items.length}><BookOpen size={16}/> Modo leitura</Button>
            </div>
            {batchBusy && <div className="automation-progress" role="status"><div style={{ width: `${Math.max(4, batchCurrent / items.length * 100)}%` }}/><span>Processando página {batchCurrent} de {items.length}</span></div>}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-foreground">
              Galeria{" "}
              <span className="text-sm font-normal text-muted-foreground">
                ({items.length} imagens)
              </span>
            </h2>
            <div className="flex items-center gap-2">
              <Button
                onClick={() => setItems([])}
                disabled={!items.length}
                className="rounded-lg border border-border px-3 py-2 text-sm text-foreground transition-colors hover:bg-secondary disabled:opacity-40"
              >
                Limpar
              </Button>
              <Button
                onClick={download}
                disabled={!items.length || busy}
                className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                {busy ? "Compactando…" : "Baixar ZIP"}
              </Button>
            </div>
          </div>

          {status && <p className="mt-3 text-xs text-muted-foreground">{status}</p>}

          {items.length === 0 ? (
            <div className="mt-6 rounded-lg border border-dashed border-border p-12 text-center text-sm text-muted-foreground">
              Sua galeria está vazia.
            </div>
          ) : (
            <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {items.map((item, idx) => (
                <li
                  key={item.id}
                  draggable
                  onDragStart={() => setDragId(item.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => dropOn(item.id)}
                  className={`group overflow-hidden rounded-lg border border-border bg-card ${
                    dragId === item.id ? "opacity-50" : ""
                  }`}
                >
                  <div className="relative aspect-square bg-secondary">
                    <Button
                      type="button"
                      onClick={() => setEditingId(item.id)}
                      className="size-full"
                      aria-label={`Editar e traduzir imagem ${idx + 1}`}
                    >
                      <img
                        src={item.dataUrl ?? item.url}
                        alt={`Imagem ${idx + 1}`}
                        loading="lazy"
                        className="size-full object-contain"
                      />
                    </Button>
                    {item.edited && (
                      <span className="absolute bottom-2 left-2 rounded-md bg-accent px-2 py-0.5 text-[10px] font-bold text-accent-foreground">
                        editada
                      </span>
                    )}
                    {item.processState && <span className={`process-badge process-${item.processState}`}>{item.processState === "waiting" ? "na fila" : item.processState === "processing" ? "traduzindo" : item.processState === "done" ? "pronta" : "revisar"}</span>}
                    {item.preview && <div className="preview-label">IA desenhando…</div>}
                    <span className="absolute left-2 top-2 rounded-md bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">
                      {idx + 1}
                    </span>
                    <Button
                      onClick={() => remove(item.id)}
                      aria-label="Remover imagem"
                      className="absolute right-2 top-2 rounded-md bg-destructive px-2 py-0.5 text-xs font-bold text-destructive-foreground opacity-0 transition-opacity group-hover:opacity-100"
                    >
                      ✕
                    </Button>
                  </div>
                  <div className="flex items-center justify-between gap-2 p-2">
                    <p className="truncate text-[10px] text-muted-foreground" title={item.url}>
                      {item.url.split("/").pop()}
                    </p>
                    <div className="flex shrink-0 gap-1">
                      <Button
                        onClick={() => setEditingId(item.id)}
                        className="rounded-md border border-border px-2 text-xs text-foreground hover:bg-secondary"
                      >
                        Editar
                      </Button>
                      <Button
                        onClick={() => move(item.id, -1)}
                        aria-label="Mover para trás"
                        className="rounded-md border border-border px-2 text-xs text-foreground hover:bg-secondary"
                      >
                        ←
                      </Button>
                      <Button
                        onClick={() => move(item.id, 1)}
                        aria-label="Mover para frente"
                        className="rounded-md border border-border px-2 text-xs text-foreground hover:bg-secondary"
                      >
                        →
                      </Button>
                    </div>
                  </div>
                  {item.processError && <p className="process-error" title={item.processError}>{item.processError}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {readerOpen && <ReaderMode items={items} onClose={() => !editingId && setReaderOpen(false)} onEdit={(id) => setEditingId(id)}/>}
      {editing && (
        <ImageEditor
          key={editing.id}
          src={editing.dataUrl ?? editing.url}
          page={{ index: items.findIndex((i) => i.id === editing.id), total: items.length }}
          onNavigate={(delta, dataUrl) => {
            const idx = items.findIndex((i) => i.id === editing.id);
            setItems((prev) => prev.map((i) => (i.id === editing.id ? { ...i, dataUrl, edited: true } : i)));
            const next = items[idx + delta];
            if (next) setEditingId(next.id);
          }}
          onClose={() => setEditingId(null)}
          onSave={(dataUrl) => {
            setItems((prev) =>
              prev.map((i) => (i.id === editing.id ? { ...i, dataUrl, edited: true } : i)),
            );
            setEditingId(null);
            setStatus("Imagem editada salva na galeria.");
          }}
        />
      )}
    </main>
  );
}
