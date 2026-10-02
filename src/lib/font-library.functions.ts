import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type CloudFont = {
  name: string;
  source: "google" | "upload";
  mimeType: string;
  data: string;
  detectedFont?: string | undefined;
};

const fontName = z.string().trim().min(1).max(100).regex(/^[\p{L}\p{N} ._+-]+$/u);

async function adminClient() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

function normalized(name: string) {
  return name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("en-US");
}

export const listCloudFonts = createServerFn({ method: "GET" }).handler(async (): Promise<CloudFont[]> => {
  const supabase = await adminClient();
  const { data, error } = await supabase.from("font_library").select("name,source,mime_type,font_data,detected_font").order("usage_count", { ascending: false }).limit(100);
  if (error) throw new Error("Não foi possível abrir a biblioteca de fontes.");
  return (data ?? []).map((font) => ({ name: font.name, source: font.source as "google" | "upload", mimeType: font.mime_type, data: font.font_data, detectedFont: font.detected_font ?? undefined }));
});

export const ensureCloudFont = createServerFn({ method: "POST" })
  .inputValidator((value: unknown) => z.object({ candidates: z.array(fontName).min(1).max(8), detectedFont: fontName }).parse(value))
  .handler(async ({ data }): Promise<CloudFont> => {
    const supabase = await adminClient();
    for (const candidate of data.candidates) {
      const key = normalized(candidate);
      const { data: existing } = await supabase.from("font_library").select("name,source,mime_type,font_data,detected_font,usage_count").eq("normalized_name", key).maybeSingle();
      if (existing) {
        await supabase.from("font_library").update({ usage_count: existing.usage_count + 1, detected_font: data.detectedFont }).eq("normalized_name", key);
        return { name: existing.name, source: existing.source as "google" | "upload", mimeType: existing.mime_type, data: existing.font_data, detectedFont: data.detectedFont };
      }

      const family = encodeURIComponent(candidate).replace(/%20/g, "+");
      const stylesheetUrl = `https://fonts.googleapis.com/css2?family=${family}:ital,wght@0,400;0,700;1,400&display=swap`;
      const cssResponse = await fetch(stylesheetUrl, { headers: { "User-Agent": "Mozilla/5.0" } });
      if (!cssResponse.ok) continue;
      const css = await cssResponse.text();
      const urls = [...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map((match) => match[1]).filter((url): url is string => Boolean(url));
      const fontUrl = urls.at(-1);
      if (!fontUrl) continue;
      const fontResponse = await fetch(fontUrl);
      if (!fontResponse.ok) continue;
      const bytes = new Uint8Array(await fontResponse.arrayBuffer());
      if (bytes.byteLength > 2_000_000) continue;
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const mimeType = fontResponse.headers.get("content-type")?.split(";")[0] || "font/woff2";
      const fontData = `data:${mimeType};base64,${btoa(binary)}`;
      const row = { name: candidate, normalized_name: key, source: "google", mime_type: mimeType, font_data: fontData, stylesheet_url: stylesheetUrl, detected_font: data.detectedFont, usage_count: 1 };
      const { error } = await supabase.from("font_library").upsert(row, { onConflict: "normalized_name" });
      if (error) throw new Error("A fonte foi encontrada, mas não pôde ser guardada.");
      return { name: candidate, source: "google", mimeType, data: fontData, detectedFont: data.detectedFont };
    }
    throw new Error("Nenhuma fonte semelhante disponível foi encontrada para download.");
  });