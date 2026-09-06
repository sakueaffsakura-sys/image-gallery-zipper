import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const schema = z.object({
  /** Data URL of the cropped balloon (or the whole page). */
  imageDataUrl: z.string().startsWith("data:image/"),
  mode: z.enum(["balloon", "page"]).default("balloon"),
});

export type BalloonAnalysis = {
  originalText: string;
  sourceLanguage: string;
  translation: string;
  fontName: string;
  fontCss: string;
  isBold: boolean;
  isItalic: boolean;
  isUppercase: boolean;
  textColor: string;
  notes: string;
};

const SYSTEM = `Você é um especialista em tipografia e localização de quadrinhos/manhwa.
Analise a imagem recebida (um balão de fala ou uma página). Faça:
1) Transcreva EXATAMENTE o texto visível.
2) Identifique o idioma de origem.
3) Traduza para português do Brasil, mantendo o tom e o tamanho curto de balão.
4) Identifique a fonte usada: nome provável da fonte tipográfica, uma pilha CSS equivalente e disponível em navegadores, se é negrito, itálico, se está em CAIXA ALTA, e a cor aproximada do texto em hexadecimal.
Responda SOMENTE com JSON válido no formato:
{"originalText":"","sourceLanguage":"","translation":"","fontName":"","fontCss":"","isBold":false,"isItalic":false,"isUppercase":false,"textColor":"#000000","notes":""}`;

export const analyzeBalloon = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => schema.parse(data))
  .handler(async ({ data }): Promise<BalloonAnalysis> => {
    const apiKey = process.env["LOVABLE_API_KEY"];
    if (!apiKey) throw new Error("Serviço de IA não configurado.");

    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: "google/gemini-3.7-flash",
        messages: [
          { role: "system", content: SYSTEM },
          {
            role: "user",
            content: [
              {
                type: "text",
                text:
                  data.mode === "balloon"
                    ? "Este recorte é um balão de fala. Analise e traduza."
                    : "Esta é a página inteira. Analise o texto principal e traduza.",
              },
              { type: "image_url", image_url: { url: data.imageDataUrl } },
            ],
          },
        ],
      }),
    });

    if (!res.ok) {
      const body = await res.text();
      if (res.status === 429) throw new Error("Muitas requisições. Aguarde alguns segundos.");
      if (res.status === 402)
        throw new Error("Os créditos de IA do projeto acabaram. Adicione créditos no Lovable.");
      if (res.status === 403)
        throw new Error("O uso de IA está bloqueado nas configurações do projeto.");
      throw new Error(`Falha na análise (${res.status}): ${body.slice(0, 200)}`);
    }

    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = json.choices?.[0]?.message?.content ?? "";
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) throw new Error("A IA não retornou um resultado legível.");

    const parsed = JSON.parse(match[0]) as Partial<BalloonAnalysis>;
    return {
      originalText: parsed.originalText ?? "",
      sourceLanguage: parsed.sourceLanguage ?? "?",
      translation: parsed.translation ?? "",
      fontName: parsed.fontName ?? "Desconhecida",
      fontCss: parsed.fontCss || "system-ui, sans-serif",
      isBold: Boolean(parsed.isBold),
      isItalic: Boolean(parsed.isItalic),
      isUppercase: Boolean(parsed.isUppercase),
      textColor: parsed.textColor ?? "#000000",
      notes: parsed.notes ?? "",
    };
  });
