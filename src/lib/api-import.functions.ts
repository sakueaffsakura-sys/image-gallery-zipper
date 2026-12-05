import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { extractImages } from "./api-import";
import { safeFetch } from "./safe-fetch.server";

export const importFromApi = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ url: z.string().url().max(2000) }).parse(d))
  .handler(async ({ data }) => {
    const { bytes } = await safeFetch(data.url, { accept: "application/json", maxBytes: 10 * 1024 * 1024, referer: false });
    let json: unknown;
    try { json = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new Error("O link não retornou JSON."); }
    return extractImages(json);
  });
