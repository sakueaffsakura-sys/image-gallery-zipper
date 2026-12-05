import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { safeFetch } from "./safe-fetch.server";

const schema = z.object({ url: z.string().url().max(4000) });

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function sniffImageType(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50) return "image/png";
  if (b[0] === 0x47 && b[1] === 0x49) return "image/gif";
  if (b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return "image/avif";
  if (b[0] === 0x42 && b[1] === 0x4d) return "image/bmp";
  return null;
}

/** Fetches an image server-side so the browser canvas is not blocked by CORS. */
export const fetchImageData = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => schema.parse(data))
  .handler(async ({ data }) => {
    let res;
    try { res = await safeFetch(data.url, { accept: "image/*" }); }
    catch (e) { throw new Error(`Não foi possível baixar a imagem: ${e instanceof Error ? e.message : "erro"}`); }
    // Many CDNs send application/octet-stream; trust the file bytes over the header.
    const type = sniffImageType(res.bytes) ?? (res.type.startsWith("image/") ? res.type.split(";")[0]! : null);
    if (!type) throw new Error("O link não é uma imagem.");
    return { dataUrl: `data:${type};base64,${bytesToBase64(res.bytes)}` };
  });
