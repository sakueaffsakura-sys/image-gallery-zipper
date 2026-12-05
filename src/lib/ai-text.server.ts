import { createOpenAI } from "@ai-sdk/openai";
type Gateway = ReturnType<typeof createOpenAI>;

/** Lovable AI gateway provider; keeps the gateway run id across calls of one request. */
export function gatewayProvider(key: string): Gateway {
  let runId: string | undefined;
  return createOpenAI({
    baseURL: "https://ai.gateway.lovable.dev/v1",
    apiKey: key,
    headers: { "Lovable-API-Key": key, "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
    fetch: async (url, init) => {
      const headers = new Headers(init?.headers);
      if (runId) headers.set("X-Lovable-AIG-Run-ID", runId);
      const res = await fetch(url, { ...init, headers });
      runId = res.headers.get("X-Lovable-AIG-Run-ID") ?? runId;
      return res;
    },
  });
}

/** Uses the user's own OpenAI key when set; otherwise the built-in gateway model. */
export function pickTextModel(gateway: Gateway) {
  const own = process.env["OPENAI_API_KEY"];
  if (own) return createOpenAI({ apiKey: own }).responses(process.env["OPENAI_MODEL"] || "gpt-5");
  return gateway.responses("openai/gpt-6-astra");
}
export const usingOwnOpenAI = () => Boolean(process.env["OPENAI_API_KEY"]);
