import { createServerFn } from "@tanstack/react-start";
import { zipSync, type Zippable } from "fflate";
import { z } from "zod";

const schema = z.object({
  urls: z.array(z.string().url()).min(1).max(200),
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

export const buildZip = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => schema.parse(data))
  .handler(async ({ data }) => {
    const files: Zippable = {};
    const failed: string[] = [];

    await Promise.all(
      data.urls.map(async (url, i) => {
        try {
          const res = await fetch(url, {
            headers: { Referer: new URL(url).origin + "/", "User-Agent": "Mozilla/5.0" },
          });
          if (!res.ok) throw new Error(String(res.status));
          const buf = new Uint8Array(await res.arrayBuffer());
          const name = `${String(i + 1).padStart(3, "0")}.${extFromType(res.headers.get("content-type"))}`;
          files[name] = buf;
        } catch {
          failed.push(url);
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
