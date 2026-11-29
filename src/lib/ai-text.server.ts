import { createOpenAI } from "@ai-sdk/openai";
type Gateway = ReturnType<typeof createOpenAI>;
/** Uses the user's own OpenAI key when set; otherwise the built-in gateway model. */
export function pickTextModel(gateway: Gateway) {
  const own = process.env["OPENAI_API_KEY"];
  if (own) return createOpenAI({ apiKey: own }).responses(process.env["OPENAI_MODEL"] || "gpt-5");
  return gateway.responses("openai/gpt-6-astra");
}
export const usingOwnOpenAI = () => Boolean(process.env["OPENAI_API_KEY"]);
