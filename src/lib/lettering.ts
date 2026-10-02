import type { ScriptLine } from "@/lib/translate.functions";

function loadImg(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Não foi possível abrir a página."));
    img.src = src;
  });
}

/** Median colour of the pixels on the rectangle's border — the balloon colour around the letters. */
function sampleBorder(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const pts: [number, number][] = [];
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const px = x + (w * i) / steps, py = y + (h * i) / steps;
    pts.push([px, y], [px, y + h], [x, py], [x + w, py]);
  }
  const rs: number[] = [], gs: number[] = [], bs: number[] = [];
  for (const [px, py] of pts) {
    const cx = Math.max(0, Math.min(W - 1, Math.round(px))), cy = Math.max(0, Math.min(H - 1, Math.round(py)));
    const d = ctx.getImageData(cx, cy, 1, 1).data;
    rs.push(d[0] ?? 255); gs.push(d[1] ?? 255); bs.push(d[2] ?? 255);
  }
  const med = (a: number[]) => a.sort((m, n) => m - n)[Math.floor(a.length / 2)] ?? 255;
  return `rgb(${med(rs)},${med(gs)},${med(bs)})`;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width <= maxW || !cur) cur = t;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

/**
 * Erases the original lettering inside each box and writes the translation in place.
 * Works at the page's full resolution and never alters pixels outside the boxes,
 * so the artwork and the seams between pages stay identical.
 */
export async function letterPage(src: string, lines: ScriptLine[], font = "Comic Neue") {
  const img = await loadImg(src);
  const c = document.createElement("canvas");
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  try { await document.fonts.load(`700 24px "${font}"`); } catch { /* font fallback */ }
  for (const l of lines) {
    if (!l.translation.trim()) continue;
    const [nx, ny, nw, nh] = l.box;
    const padX = (nw / 1000) * c.width * 0.08 + 3, padY = (nh / 1000) * c.height * 0.08 + 3;
    const x = Math.max(0, (nx / 1000) * c.width - padX);
    const y = Math.max(0, (ny / 1000) * c.height - padY);
    const w = Math.min(c.width - x, (nw / 1000) * c.width + padX * 2);
    const h = Math.min(c.height - y, (nh / 1000) * c.height + padY * 2);
    if (w < 6 || h < 6) continue;
    ctx.fillStyle = sampleBorder(ctx, x, y, w, h);
    ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.min(w, h) * 0.25); ctx.fill();

    const text = l.uppercase ? l.translation.toLocaleUpperCase("pt-BR") : l.translation;
    const weight = l.bold || l.kind === "grito" ? "700" : "700";
    const style = l.kind === "pensamento" ? "italic " : "";
    // Letters may spread slightly beyond the erased box (the balloon is wider than its text).
    const innerW = Math.min(w * (l.kind === "narração" ? 0.94 : 1.15), c.width * 0.9), innerH = Math.max(h * 1.1, c.width * 0.04);
    const minSize = Math.max(12, Math.round(c.width * 0.028));
    let size = Math.min(innerH, Math.round(c.width * 0.06)), rows: string[] = [];
    for (; size >= minSize; size -= 1) {
      ctx.font = `${style}${weight} ${size}px "${font}", "Comic Sans MS", sans-serif`;
      rows = wrap(ctx, text, innerW);
      if (rows.length * size * 1.15 <= innerH && rows.every((r) => ctx.measureText(r).width <= innerW)) break;
    }
    ctx.fillStyle = l.color.startsWith("#") ? l.color : `#${l.color}`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const lh = size * 1.15, top = y + h / 2 - ((rows.length - 1) * lh) / 2;
    rows.forEach((r, i) => ctx.fillText(r, x + w / 2, top + i * lh));
  }
  return c.toDataURL("image/png");
}
