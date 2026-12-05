/**
 * Server-side fetch for user-supplied URLs.
 * Blocks non-http(s) schemes and private/internal hosts (SSRF), applies a timeout
 * and a max response size so one bad link cannot hang or exhaust the server.
 */
const PRIVATE_HOST = [
  /^localhost$/i,
  /\.local(host)?$/i,
  /\.internal$/i,
  /^0\./,
  /^10\./,
  /^127\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
  /^\[?(::1?|f[cd][0-9a-f]{2}:.*|fe80:.*|::ffff:.*)\]?$/i,
];

export function assertPublicUrl(raw: string): URL {
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error("Link inválido."); }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Só links http(s) são aceitos.");
  if (PRIVATE_HOST.some((re) => re.test(u.hostname))) throw new Error("Endereço não permitido.");
  return u;
}

type Opts = { maxBytes?: number; timeoutMs?: number; accept?: string; referer?: boolean };

export async function safeFetch(raw: string, opts: Opts = {}) {
  const { maxBytes = 25 * 1024 * 1024, timeoutMs = 20000, accept, referer = true } = opts;
  let url = assertPublicUrl(raw);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    // Follow redirects manually so every hop is checked against the blocklist.
    let res: Response | undefined;
    for (let hop = 0; hop < 5; hop++) {
      const headers: Record<string, string> = { "User-Agent": "Mozilla/5.0 ZipShot" };
      if (referer) headers["Referer"] = url.origin + "/";
      if (accept) headers["Accept"] = accept;
      res = await fetch(url, { headers, redirect: "manual", signal: ctrl.signal });
      const loc = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
      if (!loc) break;
      url = assertPublicUrl(new URL(loc, url).toString());
      res = undefined;
    }
    if (!res) throw new Error("Redirecionamentos demais.");
    if (!res.ok) throw new Error(`O servidor respondeu ${res.status}.`);
    const declared = Number(res.headers.get("content-length") || 0);
    if (declared > maxBytes) throw new Error("Arquivo grande demais.");
    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > maxBytes) { await reader.cancel(); throw new Error("Arquivo grande demais."); }
        chunks.push(value);
      }
    }
    const bytes = new Uint8Array(size);
    let off = 0;
    for (const c of chunks) { bytes.set(c, off); off += c.length; }
    return { bytes, type: res.headers.get("content-type") ?? "" };
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") throw new Error("O servidor demorou demais para responder.");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
