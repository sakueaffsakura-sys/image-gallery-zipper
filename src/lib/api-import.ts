const IMG = /\.(jpe?g|png|webp|gif|avif|bmp)(\?|#|$)/i;

/** Finds the chapter page list inside any JSON: prefers known page arrays (cutImages, pages, images), else every image URL in document order. */
export function extractImages(json: unknown): { title: string; urls: string[] } {
  let title = "";
  const found: string[] = [];
  let best: string[] = [];
  const walk = (v: unknown, key = "") => {
    if (typeof v === "string") { if (/^https?:\/\//.test(v) && IMG.test(v) && !/thumb/i.test(v)) found.push(v); if (!title && key === "title") title = v; return; }
    if (Array.isArray(v)) {
      const urls = v.flatMap((x) => { const s: string[] = []; const inner = (y: unknown) => { if (typeof y === "string" && /^https?:\/\//.test(y) && IMG.test(y)) s.push(y); else if (y && typeof y === "object") Object.values(y).forEach(inner); }; inner(x); return s.slice(0, 1); });
      if (/cut|page|image|img|chapter/i.test(key) && urls.length > best.length) best = urls;
      v.forEach((x) => walk(x, key));
      return;
    }
    if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  walk(json);
  const urls = [...new Set(best.length >= 2 ? best : found)];
  return { title, urls };
}
