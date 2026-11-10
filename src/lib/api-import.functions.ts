import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { extractImages } from "./api-import";

export const importFromApi = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ url: z.string().url().max(2000) }).parse(d))
  .handler(async ({ data }) => {
    const u = new URL(data.url);
    if (!/^https?:$/.test(u.protocol)) throw new Error("Link inválido.");
    const res = await fetch(u, { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0 ZipShot" } });
    if (!res.ok) throw new Error(`A API respondeu ${res.status}.`);
    const text = await res.text();
    let json: unknown;
    try { json = JSON.parse(text); } catch { throw new Error("O link não retornou JSON."); }
    return extractImages(json);
  });
