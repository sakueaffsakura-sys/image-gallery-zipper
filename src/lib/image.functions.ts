import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const schema = z.object({ url: z.string().url() });

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Fetches an image server-side so the browser canvas is not blocked by CORS. */
export const fetchImageData = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => schema.parse(data))
  .handler(async ({ data }) => {
    const res = await fetch(data.url, {
      headers: { Referer: new URL(data.url).origin + "/", "User-Agent": "Mozilla/5.0" },
    });
    if (!res.ok) throw new Error(`Não foi possível baixar a imagem (${res.status})`);
    const type = res.headers.get("content-type") ?? "image/jpeg";
    const bytes = new Uint8Array(await res.arrayBuffer());
    return { dataUrl: `data:${type};base64,${bytesToBase64(bytes)}` };
  });
