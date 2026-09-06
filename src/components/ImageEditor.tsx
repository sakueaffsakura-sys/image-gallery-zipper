import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchImageData } from "@/lib/image.functions";
import { analyzeBalloon, type BalloonAnalysis } from "@/lib/translate.functions";

type TextItem = {
  id: string;
  x: number;
  y: number;
  text: string;
  fontCss: string;
  size: number;
  color: string;
  bold: boolean;
  italic: boolean;
  maxWidth: number;
  lineHeight: number;
  stroke: boolean;
};

type Tool = "brush" | "select" | "text";
type Rect = { x: number; y: number; w: number; h: number };

const FONT_OPTIONS = [
  { label: "Sistema (sans)", value: "system-ui, sans-serif" },
  { label: "Comic / manhwa", value: "'Comic Sans MS', 'Comic Neue', cursive" },
  { label: "Impacto (grito)", value: "Impact, 'Arial Black', sans-serif" },
  { label: "Serifada", value: "Georgia, 'Times New Roman', serif" },
  { label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { label: "Verdana", value: "Verdana, Geneva, sans-serif" },
];

export function ImageEditor({
  src,
  onClose,
  onSave,
}: {
  src: string;
  onClose: () => void;
  onSave: (dataUrl: string) => void;
}) {
  const viewRef = useRef<HTMLCanvasElement | null>(null);
  const baseRef = useRef<HTMLCanvasElement | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const drawingRef = useRef(false);
  const lastRef = useRef<{ x: number; y: number } | null>(null);
  const selStartRef = useRef<{ x: number; y: number } | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [scale, setScale] = useState(1);

  const [tool, setTool] = useState<Tool>("select");
  const [brushColor, setBrushColor] = useState("#ffffff");
  const [brushSize, setBrushSize] = useState(24);
  const [sel, setSel] = useState<Rect | null>(null);

  const [texts, setTexts] = useState<TextItem[]>([]);
  const [analysis, setAnalysis] = useState<BalloonAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [draft, setDraft] = useState("");
  const [fontCss, setFontCss] = useState(FONT_OPTIONS[0]!.value);
  const [fontSize, setFontSize] = useState(22);
  const [textColor, setTextColor] = useState("#111111");
  const [bold, setBold] = useState(true);
  const [italic, setItalic] = useState(false);
  const [stroke, setStroke] = useState(true);

  const loadImage = useServerFn(fetchImageData);
  const analyze = useServerFn(analyzeBalloon);

  const render = useCallback(() => {
    const view = viewRef.current;
    const base = baseRef.current;
    if (!view || !base) return;
    const ctx = view.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, view.width, view.height);
    ctx.drawImage(base, 0, 0);

    for (const t of texts) {
      ctx.save();
      ctx.font = `${t.italic ? "italic " : ""}${t.bold ? "700 " : "400 "}${t.size}px ${t.fontCss}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = Math.max(2, t.size / 6);
      ctx.strokeStyle = "#ffffff";
      ctx.fillStyle = t.color;
      const words = t.text.split(/\s+/);
      const lines: string[] = [];
      let line = "";
      for (const w of words) {
        const test = line ? `${line} ${w}` : w;
        if (ctx.measureText(test).width > t.maxWidth && line) {
          lines.push(line);
          line = w;
        } else line = test;
      }
      if (line) lines.push(line);
      const total = (lines.length - 1) * t.size * t.lineHeight;
      lines.forEach((l, i) => {
        const y = t.y - total / 2 + i * t.size * t.lineHeight;
        if (t.stroke) ctx.strokeText(l, t.x, y);
        ctx.fillText(l, t.x, y);
      });
      ctx.restore();
    }

    if (sel) {
      ctx.save();
      ctx.strokeStyle = "#f5a524";
      ctx.lineWidth = Math.max(2, size.w / 400);
      ctx.setLineDash([10, 8]);
      ctx.strokeRect(sel.x, sel.y, sel.w, sel.h);
      ctx.restore();
    }
  }, [texts, sel, size.w]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const dataUrl = src.startsWith("data:") ? src : (await loadImage({ data: { url: src } })).dataUrl;
        const img = new Image();
        img.onload = () => {
          if (cancelled) return;
          const base = document.createElement("canvas");
          base.width = img.naturalWidth;
          base.height = img.naturalHeight;
          base.getContext("2d")!.drawImage(img, 0, 0);
          baseRef.current = base;
          setSize({ w: img.naturalWidth, h: img.naturalHeight });
          setScale(Math.min(1, 760 / img.naturalWidth));
          setFontSize(Math.max(14, Math.round(img.naturalWidth / 34)));
          setBrushSize(Math.max(10, Math.round(img.naturalWidth / 40)));
          setLoading(false);
        };
        img.onerror = () => !cancelled && setError("Não foi possível abrir a imagem.");
        img.src = dataUrl;
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Falha ao carregar a imagem.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [src, loadImage]);

  useEffect(() => {
    if (!loading) render();
  }, [loading, render]);

  function pos(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * size.w,
      y: ((e.clientY - rect.top) / rect.height) * size.h,
    };
  }

  function pushHistory() {
    const base = baseRef.current;
    if (!base) return;
    const ctx = base.getContext("2d")!;
    historyRef.current.push(ctx.getImageData(0, 0, base.width, base.height));
    if (historyRef.current.length > 20) historyRef.current.shift();
  }

  function undo() {
    const snap = historyRef.current.pop();
    const base = baseRef.current;
    if (!snap || !base) return;
    base.getContext("2d")!.putImageData(snap, 0, 0);
    render();
  }

  function onDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const p = pos(e);
    if (tool === "brush") {
      pushHistory();
      drawingRef.current = true;
      lastRef.current = p;
      paint(p, p);
    } else if (tool === "select") {
      selStartRef.current = p;
      setSel({ x: p.x, y: p.y, w: 0, h: 0 });
    } else if (tool === "text") {
      if (!draft.trim()) return;
      setTexts((prev) => [
        ...prev,
        {
          id: `${Date.now()}`,
          x: p.x,
          y: p.y,
          text: draft,
          fontCss,
          size: fontSize,
          color: textColor,
          bold,
          italic,
          stroke,
          maxWidth: sel?.w && sel.w > 40 ? sel.w * 0.9 : size.w * 0.35,
          lineHeight: 1.2,
        },
      ]);
    }
  }

  function paint(from: { x: number; y: number }, to: { x: number; y: number }) {
    const base = baseRef.current;
    if (!base) return;
    const ctx = base.getContext("2d")!;
    ctx.save();
    ctx.strokeStyle = brushColor;
    ctx.lineWidth = brushSize;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
    render();
  }

  function onMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const p = pos(e);
    if (tool === "brush" && drawingRef.current && lastRef.current) {
      paint(lastRef.current, p);
      lastRef.current = p;
    } else if (tool === "select" && selStartRef.current) {
      const s = selStartRef.current;
      setSel({
        x: Math.min(s.x, p.x),
        y: Math.min(s.y, p.y),
        w: Math.abs(p.x - s.x),
        h: Math.abs(p.y - s.y),
      });
    }
  }

  function onUp() {
    drawingRef.current = false;
    lastRef.current = null;
    selStartRef.current = null;
  }

  async function runAnalysis(mode: "balloon" | "page") {
    const base = baseRef.current;
    if (!base) return;
    setAnalyzing(true);
    setError(null);
    try {
      let dataUrl: string;
      if (mode === "balloon" && sel && sel.w > 8 && sel.h > 8) {
        const crop = document.createElement("canvas");
        crop.width = Math.round(sel.w);
        crop.height = Math.round(sel.h);
        crop
          .getContext("2d")!
          .drawImage(base, sel.x, sel.y, sel.w, sel.h, 0, 0, crop.width, crop.height);
        dataUrl = crop.toDataURL("image/png");
      } else {
        dataUrl = base.toDataURL("image/jpeg", 0.9);
        mode = "page";
      }
      const result = await analyze({ data: { imageDataUrl: dataUrl, mode } });
      setAnalysis(result);
      setDraft(result.isUppercase ? result.translation.toUpperCase() : result.translation);
      setFontCss(result.fontCss || FONT_OPTIONS[0]!.value);
      setBold(result.isBold);
      setItalic(result.isItalic);
      setTextColor(/^#[0-9a-f]{6}$/i.test(result.textColor) ? result.textColor : "#111111");
      setTool("text");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao analisar o balão.");
    } finally {
      setAnalyzing(false);
    }
  }

  function save() {
    const prev = sel;
    setSel(null);
    requestAnimationFrame(() => {
      render();
      const view = viewRef.current;
      if (view) onSave(view.toDataURL("image/png"));
      setSel(prev);
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-black/80 p-4">
      <div
        className="w-full max-w-6xl rounded-xl border border-border bg-card p-4"
        style={{ boxShadow: "var(--shadow-panel)" }}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-foreground">Editor de tradução</h2>
          <div className="flex gap-2">
            <button
              onClick={save}
              className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              Salvar na galeria
            </button>
            <button
              onClick={onClose}
              className="rounded-lg border border-border px-3 py-1.5 text-sm text-foreground hover:bg-secondary"
            >
              Fechar
            </button>
          </div>
        </div>

        {error && <p className="mb-3 text-xs text-destructive">{error}</p>}

        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <div className="overflow-auto rounded-lg border border-border bg-secondary p-2">
            {loading ? (
              <div className="p-16 text-center text-sm text-muted-foreground">Carregando imagem…</div>
            ) : (
              <canvas
                ref={viewRef}
                width={size.w}
                height={size.h}
                style={{ width: size.w * scale, height: size.h * scale, touchAction: "none" }}
                className="mx-auto block cursor-crosshair rounded"
                onPointerDown={onDown}
                onPointerMove={onMove}
                onPointerUp={onUp}
                onPointerLeave={onUp}
              />
            )}
          </div>

          <aside className="space-y-4 text-sm">
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Ferramenta
              </p>
              <div className="flex gap-2">
                {(
                  [
                    ["select", "Selecionar balão"],
                    ["brush", "Pincel"],
                    ["text", "Texto"],
                  ] as const
                ).map(([t, label]) => (
                  <button
                    key={t}
                    onClick={() => setTool(t)}
                    className={`flex-1 rounded-lg border px-2 py-1.5 text-xs ${
                      tool === t
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border text-foreground hover:bg-secondary"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {tool === "brush" && (
              <div className="space-y-2 rounded-lg border border-border p-3">
                <label className="flex items-center justify-between gap-2 text-xs">
                  Cor
                  <input
                    type="color"
                    value={brushColor}
                    onChange={(e) => setBrushColor(e.target.value)}
                    className="h-8 w-14 rounded border border-border bg-transparent"
                  />
                </label>
                <label className="block text-xs">
                  Espessura: {brushSize}px
                  <input
                    type="range"
                    min={2}
                    max={200}
                    value={brushSize}
                    onChange={(e) => setBrushSize(Number(e.target.value))}
                    className="mt-1 w-full accent-[oklch(0.79_0.16_78)]"
                  />
                </label>
                <p className="text-[11px] text-muted-foreground">
                  Pinte por cima do texto original para apagá-lo antes de escrever a tradução.
                </p>
              </div>
            )}

            <div className="space-y-2 rounded-lg border border-border p-3">
              <button
                onClick={() => runAnalysis("balloon")}
                disabled={analyzing}
                className="w-full rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-accent-foreground hover:opacity-90 disabled:opacity-40"
              >
                {analyzing ? "Analisando…" : "Analisar balão selecionado"}
              </button>
              <button
                onClick={() => runAnalysis("page")}
                disabled={analyzing}
                className="w-full rounded-lg border border-border px-3 py-2 text-xs text-foreground hover:bg-secondary disabled:opacity-40"
              >
                Analisar a página inteira
              </button>
              {analysis && (
                <dl className="space-y-1 pt-2 text-[11px] text-muted-foreground">
                  <div>
                    <dt className="inline font-semibold text-foreground">Original: </dt>
                    <dd className="inline">{analysis.originalText || "—"}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-foreground">Idioma: </dt>
                    <dd className="inline">{analysis.sourceLanguage}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-foreground">Fonte detectada: </dt>
                    <dd className="inline">
                      {analysis.fontName}
                      {analysis.isBold ? " · negrito" : ""}
                      {analysis.isItalic ? " · itálico" : ""}
                      {analysis.isUppercase ? " · caixa alta" : ""}
                    </dd>
                  </div>
                  {analysis.notes && <p className="pt-1">{analysis.notes}</p>}
                </dl>
              )}
            </div>

            <div className="space-y-2 rounded-lg border border-border p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Tradução em português
              </p>
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={3}
                placeholder="Texto que será escrito na imagem"
                className="w-full rounded-lg border border-input bg-background px-2 py-1.5 text-xs text-foreground outline-none focus:ring-2 focus:ring-ring"
              />
              <select
                value={fontCss}
                onChange={(e) => setFontCss(e.target.value)}
                className="w-full rounded-lg border border-input bg-background px-2 py-1.5 text-xs text-foreground"
              >
                {[
                  ...FONT_OPTIONS,
                  ...(analysis && !FONT_OPTIONS.some((f) => f.value === analysis.fontCss)
                    ? [{ label: `Detectada: ${analysis.fontName}`, value: analysis.fontCss }]
                    : []),
                ].map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
              <label className="block text-xs">
                Tamanho: {fontSize}px
                <input
                  type="range"
                  min={8}
                  max={140}
                  value={fontSize}
                  onChange={(e) => setFontSize(Number(e.target.value))}
                  className="mt-1 w-full accent-[oklch(0.79_0.16_78)]"
                />
              </label>
              <div className="flex items-center gap-2 text-xs">
                <input
                  type="color"
                  value={textColor}
                  onChange={(e) => setTextColor(e.target.value)}
                  className="h-8 w-12 rounded border border-border bg-transparent"
                />
                <label className="flex items-center gap-1">
                  <input type="checkbox" checked={bold} onChange={(e) => setBold(e.target.checked)} />
                  Negrito
                </label>
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={italic}
                    onChange={(e) => setItalic(e.target.checked)}
                  />
                  Itálico
                </label>
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={stroke}
                    onChange={(e) => setStroke(e.target.checked)}
                  />
                  Contorno
                </label>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Com a ferramenta “Texto” ativa, clique na imagem para posicionar a tradução.
              </p>
            </div>

            <div className="flex gap-2">
              <button
                onClick={undo}
                className="flex-1 rounded-lg border border-border px-3 py-2 text-xs text-foreground hover:bg-secondary"
              >
                Desfazer pincel
              </button>
              <button
                onClick={() => setTexts((p) => p.slice(0, -1))}
                className="flex-1 rounded-lg border border-border px-3 py-2 text-xs text-foreground hover:bg-secondary"
              >
                Remover último texto
              </button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
