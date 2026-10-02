export type SavedFont = { name: string; source: 'google' | 'file'; data?: string };
const KEY = 'zipshot-fonts';
export function savedFonts(): SavedFont[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; }
}
function store(font: SavedFont) {
  const list = savedFonts().filter(f => f.name !== font.name);
  list.push(font);
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { throw new Error('Sem espaço para guardar esta fonte no navegador.'); }
}
export function removeFont(name: string) { localStorage.setItem(KEY, JSON.stringify(savedFonts().filter(f => f.name !== name))); }
async function loadGoogle(name: string) {
  const id = 'gf-' + name.replace(/\s+/g, '-');
  if (!document.getElementById(id)) {
    const link = document.createElement('link');
    link.id = id; link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(name).replace(/%20/g, '+')}:ital,wght@0,400;0,700;1,400&display=swap`;
    await new Promise<void>((ok, fail) => { link.onload = () => ok(); link.onerror = () => { link.remove(); fail(new Error(`Fonte "${name}" não encontrada no Google Fonts.`)); }; document.head.appendChild(link); });
  }
  const faces = await document.fonts.load(`16px "${name}"`, 'Áãçé');
  if (!faces.length) throw new Error(`Fonte "${name}" não encontrada no Google Fonts.`);
}
async function loadData(name: string, data: string) {
  const face = new FontFace(name, `url(${data})`);
  await face.load(); document.fonts.add(face);
}
export async function loadCloudFont(font: { name: string; data: string }) {
  await loadData(font.name, font.data);
  return font.name;
}
export async function installGoogleFont(name: string) { await loadGoogle(name); store({ name, source: 'google' }); }
export async function installFontFile(file: File) {
  const name = file.name.replace(/\.(ttf|otf|woff2?)$/i, '').replace(/[-_]+/g, ' ').trim();
  const data = await new Promise<string>((ok, fail) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => fail(new Error('Falha ao ler a fonte.')); r.readAsDataURL(file); });
  await loadData(name, data); store({ name, source: 'file', data }); return name;
}
export async function loadSavedFonts() {
  const list = savedFonts();
  await Promise.allSettled(list.map(f => f.source === 'google' ? loadGoogle(f.name) : loadData(f.name, f.data ?? '')));
  return list.map(f => f.name);
}
