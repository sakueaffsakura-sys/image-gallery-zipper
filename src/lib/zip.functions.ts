import { createServerFn } from "@tanstack/react-start";
import { zipSync, type Zippable } from "fflate";
import { z } from "zod";

const schema = z.object({
  items: z
    .array(
      z.object({
        url: z.string().min(1),
        /** Present when the image was edited in the browser: full data URL. */
        dataUrl: z.string().optional(),
      }),
    )
    .min(1)
    .max(200),
});

function extFromType(type: string | null): string {
  if (!type) return "jpg";
  if (type.includes("png")) return "png";
  if (type.includes("webp")) return "webp";
  if (type.includes("gif")) return "gif";
  if (type.includes("svg")) return "svg";
  if (type.includes("avif")) return "avif";
  return "jpg";
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export const buildZip = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => schema.parse(data))
  .handler(async ({ data }) => {
    const files: Zippable = {};
    const failed: string[] = [];

    await Promise.all(
      data.items.map(async (item, i) => {
        const prefix = String(i + 1).padStart(3, "0");
        try {
          if (item.dataUrl?.startsWith("data:")) {
            const [head, b64] = item.dataUrl.split(",");
            const type = head?.slice(5).split(";")[0] ?? "image/png";
            files[`${prefix}.${extFromType(type)}`] = base64ToBytes(b64 ?? "");
            return;
          }
          const res = await fetch(item.url, {
            headers: { Referer: new URL(item.url).origin + "/", "User-Agent": "Mozilla/5.0" },
          });
          if (!res.ok) throw new Error(String(res.status));
          const buf = new Uint8Array(await res.arrayBuffer());
          files[`${prefix}.${extFromType(res.headers.get("content-type"))}`] = buf;
        } catch {
          failed.push(item.url);
        }
      }),
    );

    if (Object.keys(files).length === 0) {
      return { base64: null as string | null, count: 0, failed };
    }

    const zipped = zipSync(files, { level: 6 });
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < zipped.length; i += chunk) {
      binary += String.fromCharCode(...zipped.subarray(i, i + chunk));
    }

    return { base64: btoa(binary), count: Object.keys(files).length, failed };
  });
