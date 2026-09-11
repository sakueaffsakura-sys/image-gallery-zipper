import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { buildZip } from "@/lib/zip.functions";
import { ImageEditor } from "@/components/ImageEditor";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ZipShot — Cole URLs, organize e baixe imagens em ZIP" },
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

type Item = { id: string; url: string; dataUrl?: string; edited?: boolean };

const IMG_RE = /\.(jpe?g|png|webp|gif|avif|svg|bmp)(\?|$)/i;

function Index() {
  const [raw, setRaw] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [onlyImages, setOnlyImages] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = items.find((i) => i.id === editingId) ?? null;
  const zip = useServerFn(buildZip);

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
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-primary">ZipShot</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Cole os links, organize e baixe tudo em um ZIP
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Um link por linha. As imagens aparecem na galeria abaixo, onde você pode remover,
            arrastar ou usar as setas para mudar a ordem.
          </p>
        </header>

        <section
          className="rounded-xl border border-border bg-card p-5"
          style={{ boxShadow: "var(--shadow-panel)" }}
        >
          <label htmlFor="urls" className="text-sm font-medium text-foreground">
            Links das imagens
          </label>
          <textarea
            id="urls"
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            rows={7}
            placeholder="https://exemplo.com/foto1.jpg&#10;https://exemplo.com/foto2.png"
            className="mt-2 w-full resize-y rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring"
          />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              onClick={add}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              Adicionar imagens
            </button>
            <label className="cursor-pointer rounded-lg border border-border bg-secondary px-4 py-2 text-sm font-semibold text-foreground hover:opacity-90">
              Escolher do computador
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
                className="size-4 accent-[oklch(0.79_0.16_78)]"
              />
              Ignorar links que não são imagens
            </label>
            <span className="text-xs text-muted-foreground">
              {parsed.length} link(s) detectado(s)
            </span>
          </div>
        </section>

        <section className="mt-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-foreground">
              Galeria{" "}
              <span className="text-sm font-normal text-muted-foreground">
                ({items.length} imagens)
              </span>
            </h2>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setItems([])}
                disabled={!items.length}
                className="rounded-lg border border-border px-3 py-2 text-sm text-foreground transition-colors hover:bg-secondary disabled:opacity-40"
              >
                Limpar
              </button>
              <button
                onClick={download}
                disabled={!items.length || busy}
                className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                {busy ? "Compactando…" : "Baixar ZIP"}
              </button>
            </div>
          </div>

          {status && <p className="mt-3 text-xs text-muted-foreground">{status}</p>}

          {items.length === 0 ? (
            <div className="mt-6 rounded-xl border border-dashed border-border p-12 text-center text-sm text-muted-foreground">
              Nenhuma imagem ainda. Cole os links acima e clique em “Adicionar imagens”.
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
                  className={`group overflow-hidden rounded-xl border border-border bg-card ${
                    dragId === item.id ? "opacity-50" : ""
                  }`}
                >
                  <div className="relative aspect-square bg-secondary">
                    <button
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
                    </button>
                    {item.edited && (
                      <span className="absolute bottom-2 left-2 rounded-md bg-accent px-2 py-0.5 text-[10px] font-bold text-accent-foreground">
                        editada
                      </span>
                    )}
                    <span className="absolute left-2 top-2 rounded-md bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">
                      {idx + 1}
                    </span>
                    <button
                      onClick={() => remove(item.id)}
                      aria-label="Remover imagem"
                      className="absolute right-2 top-2 rounded-md bg-destructive px-2 py-0.5 text-xs font-bold text-destructive-foreground opacity-0 transition-opacity group-hover:opacity-100"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2 p-2">
                    <p className="truncate text-[10px] text-muted-foreground" title={item.url}>
                      {item.url.split("/").pop()}
                    </p>
                    <div className="flex shrink-0 gap-1">
                      <button
                        onClick={() => setEditingId(item.id)}
                        className="rounded-md border border-border px-2 text-xs text-foreground hover:bg-secondary"
                      >
                        Editar
                      </button>
                      <button
                        onClick={() => move(item.id, -1)}
                        aria-label="Mover para trás"
                        className="rounded-md border border-border px-2 text-xs text-foreground hover:bg-secondary"
                      >
                        ←
                      </button>
                      <button
                        onClick={() => move(item.id, 1)}
                        aria-label="Mover para frente"
                        className="rounded-md border border-border px-2 text-xs text-foreground hover:bg-secondary"
                      >
                        →
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {editing && (
        <ImageEditor
          src={editing.dataUrl ?? editing.url}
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
