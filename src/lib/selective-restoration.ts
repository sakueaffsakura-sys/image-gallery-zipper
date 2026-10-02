import type { ScriptLine } from "@/lib/translate.functions";
import { streamImage } from "@/lib/stream-image";

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Não foi possível abrir a página para restauração."));
    image.src = src;
  });
}

function dataUrlToBlob(dataUrl: string) {
  const [header, encoded] = dataUrl.split(",");
  if (!header || !encoded) throw new Error("Recorte inválido para restauração.");
  const mime = header.match(/^data:([^;]+)/)?.[1] ?? "image/png";
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export async function restoreArtworkRegions(
  src: string,
  lines: ScriptLine[],
  onProgress?: (current: number, total: number) => void,
) {
  const targets = lines.filter((line) => line.needsArtworkRestore && line.translation.trim());
  if (!targets.length) return src;
  const source = await loadImage(src);
  const page = document.createElement("canvas");
  page.width = source.naturalWidth;
  page.height = source.naturalHeight;
  const pageContext = page.getContext("2d");
  if (!pageContext) throw new Error("Não foi possível preparar a restauração.");
  pageContext.drawImage(source, 0, 0);

  for (let index = 0; index < targets.length; index += 1) {
    const line = targets[index];
    if (!line) continue;
    onProgress?.(index + 1, targets.length);
    const [nx, ny, nw, nh] = line.box;
    const coreX = (nx / 1000) * page.width;
    const coreY = (ny / 1000) * page.height;
    const coreW = Math.max(4, (nw / 1000) * page.width);
    const coreH = Math.max(4, (nh / 1000) * page.height);
    const margin = Math.max(24, Math.min(Math.max(coreW, coreH) * 0.7, Math.min(page.width, page.height) * 0.08));
    const cropX = Math.max(0, Math.floor(coreX - margin));
    const cropY = Math.max(0, Math.floor(coreY - margin));
    const cropRight = Math.min(page.width, Math.ceil(coreX + coreW + margin));
    const cropBottom = Math.min(page.height, Math.ceil(coreY + coreH + margin));
    const cropW = cropRight - cropX;
    const cropH = cropBottom - cropY;
    const crop = document.createElement("canvas");
    crop.width = cropW;
    crop.height = cropH;
    crop.getContext("2d")?.drawImage(page, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
    const form = new FormData();
    form.append("image", dataUrlToBlob(crop.toDataURL("image/png")), "region.png");
    form.append("prompt", "Remove only the existing lettering in this comic crop. Reconstruct the exact hidden line art, object, texture, pattern, colors, lighting and shading from the surrounding visual evidence. Preserve speech-balloon borders, characters and composition exactly. Do not add text, symbols, objects, or change the framing.");
    form.append("size", "1024x1024");
    let restored = "";
    await streamImage("/api/edit-page", form, (frame, final) => { if (final) restored = frame; });
    if (!restored) throw new Error("A IA não devolveu o recorte restaurado.");
    const rebuilt = await loadImage(restored);
    const scaleX = rebuilt.naturalWidth / cropW;
    const scaleY = rebuilt.naturalHeight / cropH;
    const inset = Math.max(1, Math.min(coreW, coreH) * 0.04);
    const destX = Math.max(0, coreX + inset);
    const destY = Math.max(0, coreY + inset);
    const destW = Math.max(2, Math.min(page.width - destX, coreW - inset * 2));
    const destH = Math.max(2, Math.min(page.height - destY, coreH - inset * 2));
    const srcX = (destX - cropX) * scaleX;
    const srcY = (destY - cropY) * scaleY;
    pageContext.drawImage(rebuilt, srcX, srcY, destW * scaleX, destH * scaleY, destX, destY, destW, destH);
  }
  return page.toDataURL("image/png");
}