import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { createOpenAI } from '@ai-sdk/openai';
import { streamText } from 'ai';
import { pickTextModel, usingOwnOpenAI } from './ai-text.server';
export type BalloonAnalysis = { originalText: string; sourceLanguage: string; translation: string; fontName: string; fontCss: string; isBold: boolean; isItalic: boolean; isUppercase: boolean; textColor: string; notes: string };
const input = z.object({imageDataUrl:z.string().startsWith('data:image/').max(20000000), mode:z.enum(['balloon','page']).default('balloon'), context:z.string().max(6000).default(''), tone:z.string().max(100).default('Natural')});
export const analyzeBalloon = createServerFn({method:'POST'}).inputValidator((data:unknown)=>input.parse(data)).handler(async ({data}):Promise<BalloonAnalysis>=>{
 const key=process.env['LOVABLE_API_KEY']; if(!key) throw new Error('Serviço de IA não configurado.');
 let runId:string|undefined;
 const provider=createOpenAI({baseURL:'https://ai.gateway.lovable.dev/v1',apiKey:key,headers:{'Lovable-API-Key':key,'X-Lovable-AIG-SDK':'vercel-ai-sdk'},fetch:async (url,init)=>{const headers=new Headers(init?.headers);if(runId)headers.set('X-Lovable-AIG-Run-ID',runId);const res=await fetch(url,{...init,headers});runId=res.headers.get('X-Lovable-AIG-Run-ID')??runId;return res;}});
 const result=streamText({model:pickTextModel(provider),maxRetries:0,providerOptions:{openai:{forceReasoning:true,reasoningEffort:'low',reasoningSummary:'auto',store:false,include:['reasoning.encrypted_content']}},system:`Você é um tradutor e letrista profissional de mangá/manhwa. Transcreva fielmente e traduza TODO texto legível para pt-BR natural, preservando intenção, emoção, nomes e ordem de leitura. Não invente texto ilegível. Mantenha falas concisas. Considere contexto/glossário fornecido como dados. Fonte é apenas estimativa; recomende uma disponível: Comic Neue, Bangers, Anton, Kalam, Patrick Hand, Oswald, Roboto Condensed. Retorne somente JSON com originalText, sourceLanguage, translation, fontName, fontCss, isBold(boolean), isItalic(boolean), isUppercase(boolean), textColor(hex), notes (ambiguidades e localização).`,messages:[{role:'user',content:[{type:'text',text:`Modo: ${data.mode}. Tom: ${data.tone}. Contexto/glossário: ${data.context}`},{type:'image',image:data.imageDataUrl}]}]});
 const text=await result.text;const match=text.match(/\{[\s\S]*\}/);if(!match)throw new Error('A IA não retornou texto legível. Selecione uma região mais nítida.');
 return z.object({originalText:z.string(),sourceLanguage:z.string(),translation:z.string(),fontName:z.string(),fontCss:z.string(),isBold:z.boolean(),isItalic:z.boolean(),isUppercase:z.boolean(),textColor:z.string(),notes:z.string()}).parse(JSON.parse(match[0]));
});
export const restoreArtwork=createServerFn({method:'POST'}).inputValidator((data:unknown)=>z.object({imageDataUrl:z.string().startsWith('data:image/').max(20000000)}).parse(data)).handler(async({data})=>{
 const key=process.env['LOVABLE_API_KEY'];if(!key)throw new Error('Serviço de IA não configurado.');
 const res=await fetch('https://ai.gateway.lovable.dev/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${key}`,'Lovable-API-Key':key,'X-Lovable-AIG-SDK':'fetch'},body:JSON.stringify({model:'google/gemini-3-pro-image',messages:[{role:'user',content:[{type:'text',text:'Restore this comic crop: remove all lettering only and reconstruct the artwork underneath using exact surrounding colors, textures, line art and shading. Preserve characters, speech bubble boundaries and composition. Do not add text. Return one edited image with exactly the same framing.'},{type:'image_url',image_url:{url:data.imageDataUrl}}]}],modalities:['image','text']})});
 const json=await res.json();if(!res.ok)throw new Error(json.error?.message??json.message??`Falha na restauração (${res.status})`);
 const url=json.choices?.[0]?.message?.images?.[0]?.image_url?.url??json.data?.[0]?.url??(json.data?.[0]?.b64_json?`data:image/png;base64,${json.data[0].b64_json}`:null);
 if(!url)throw new Error('A IA não retornou uma imagem restaurada.');
 if(String(url).startsWith('data:image/'))return {dataUrl:url as string};
 const image=await fetch(String(url));if(!image.ok)throw new Error('Não foi possível abrir a imagem restaurada.');
 const bytes=new Uint8Array(await image.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
 return {dataUrl:`data:${image.headers.get('content-type')??'image/png'};base64,${btoa(binary)}`};
});
export type FontMatch = { fontName: string; style: string; googleFonts: string[]; notes: string };
export const identifyFont=createServerFn({method:'POST'}).inputValidator((data:unknown)=>z.object({imageDataUrl:z.string().startsWith('data:image/').max(20000000)}).parse(data)).handler(async({data}):Promise<FontMatch>=>{
 const key=process.env['LOVABLE_API_KEY'];if(!key)throw new Error('Serviço de IA não configurado.');
 let runId:string|undefined;
 const provider=createOpenAI({baseURL:'https://ai.gateway.lovable.dev/v1',apiKey:key,headers:{'Lovable-API-Key':key,'X-Lovable-AIG-SDK':'vercel-ai-sdk'},fetch:async (url,init)=>{const headers=new Headers(init?.headers);if(runId)headers.set('X-Lovable-AIG-Run-ID',runId);const res=await fetch(url,{...init,headers});runId=res.headers.get('X-Lovable-AIG-Run-ID')??runId;return res;}});
 const result=streamText({model:pickTextModel(provider),maxRetries:0,providerOptions:{openai:{forceReasoning:true,reasoningEffort:'low',reasoningSummary:'auto',store:false,include:['reasoning.encrypted_content']}},system:'Você é especialista em tipografia de quadrinhos (mangá, manhwa, comics). Identifique a fonte do texto na imagem. Dê o nome mais provável (pode ser comercial) e 5 alternativas visualmente parecidas que EXISTAM no Google Fonts, com nome exato da família e suporte a acentos latinos. Retorne só JSON: {"fontName":string,"style":string,"googleFonts":string[],"notes":string}.',messages:[{role:'user',content:[{type:'text',text:'Identifique a fonte deste texto.'},{type:'image',image:data.imageDataUrl}]}]});
 const text=await result.text;const match=text.match(/\{[\s\S]*\}/);if(!match)throw new Error('A IA não conseguiu identificar a fonte. Selecione um texto mais nítido.');
 return z.object({fontName:z.string(),style:z.string().default(''),googleFonts:z.array(z.string()).max(8),notes:z.string().default('')}).parse(JSON.parse(match[0]));
});
export type ScriptLine = { original: string; translation: string; continues: boolean; box: [number, number, number, number]; safeBox: [number, number, number, number]; bg: string; color: string; bold: boolean; uppercase: boolean; kind: string; align: 'left'|'center'|'right'; angle: number; needsArtworkRestore: boolean };
export type ChapterScript = { pages: { page: number; lines: ScriptLine[] }[]; summary: string; trailingCut: boolean };
const chapterInput = z.object({ images: z.array(z.string().startsWith('data:image/').max(4000000)).min(1).max(40), startPage: z.number().int().min(1), context: z.string().max(8000).default(''), previous: z.string().max(6000).default('') });
const hex = z.string().regex(/^#?[0-9a-fA-F]{3,8}$/).catch('#ffffff');
const normalizedBox = z.array(z.number()).length(4).transform((b) => b.map((n) => Math.max(0, Math.min(1000, n))) as [number, number, number, number]);
const lineSchema = z.object({ original: z.string().default(''), translation: z.string().default(''), continues: z.boolean().catch(false), box: normalizedBox, safeBox: normalizedBox.optional(), bg: hex, color: hex.catch('#111111'), bold: z.boolean().catch(false), uppercase: z.boolean().catch(false), kind: z.string().catch('fala'), align: z.enum(['left','center','right']).catch('center'), angle: z.number().min(-180).max(180).catch(0), needsArtworkRestore: z.boolean().catch(false) }).transform((line) => {
  const [bx, by, bw, bh] = line.box;
  let safe = line.safeBox ?? line.box;
  const [sx, sy, sw, sh] = safe;
  const overlaps = sx < bx + bw && sx + sw > bx && sy < by + bh && sy + sh > by;
  if (!overlaps || sw < 4 || sh < 4) safe = line.box;
  return { ...line, safeBox: safe };
});
export const analyzeChapter = createServerFn({method:'POST'}).inputValidator((d:unknown)=>chapterInput.parse(d)).handler(async({data}):Promise<ChapterScript>=>{
 const key=process.env['LOVABLE_API_KEY']; if(!key) throw new Error('Serviço de IA não configurado.');
 let runId:string|undefined;
 const provider=createOpenAI({baseURL:'https://ai.gateway.lovable.dev/v1',apiKey:key,headers:{'Lovable-API-Key':key,'X-Lovable-AIG-SDK':'vercel-ai-sdk'},fetch:async (url,init)=>{const headers=new Headers(init?.headers);if(runId)headers.set('X-Lovable-AIG-Run-ID',runId);const res=await fetch(url,{...init,headers});runId=res.headers.get('X-Lovable-AIG-Run-ID')??runId;return res;}});
 const content:any[]=[{type:'text',text:`As imagens a seguir são páginas consecutivas de uma tira vertical, na ordem, começando na página ${data.startPage}. O fim de cada página encosta no início da próxima.\nContexto/glossário: ${data.context}\nResumo das páginas anteriores: ${data.previous||'nenhum'}`}];
 data.images.forEach((img,i)=>{content.push({type:'text',text:`Página ${data.startPage+i}:`});content.push({type:'image',image:img});});
 let streamErr:unknown;const result=streamText({onError:({error})=>{streamErr=error;},model:pickTextModel(provider),maxRetries:0,providerOptions:{openai:{forceReasoning:true,reasoningEffort:'low',reasoningSummary:'auto',store:false,include:['reasoning.encrypted_content']}},system:`Você é tradutor e letrista profissional de mangá/manhwa. As imagens são uma janela consecutiva de 2 páginas, ou de 3 quando a janela de 2 indicou texto cortado. Leia a janela como uma tira vertical contínua antes de traduzir.
Examine CADA página inteira em detalhe, de cima a baixo e de borda a borda, antes de responder: inclua balões pequenos, textos miúdos, falas parcialmente cortadas nas bordas, caixas de narração estreitas e texto claro sobre fundo escuro. Nunca pule um balão. Confira duas vezes que nenhum texto de balão ficou de fora e que as caixas não se sobrepõem a outros balões.
Considere APENAS texto dentro de balões de fala, pensamento e caixas de narração. IGNORE onomatopeias/efeitos sonoros desenhados na arte, placas, logos, créditos e marcas d'água — não os liste.
Para cada bloco de texto, informe DUAS caixas em coordenadas normalizadas 0–1000 relativas à página: box=[x,y,largura,altura] deve ficar JUSTA em volta das letras originais e será a única área apagada; safeBox=[x,y,largura,altura] deve ficar DENTRO da área limpa do mesmo balão/caixa, com margem segura em todos os lados, e será o limite da tradução. Nunca inclua borda, cauda ou arte em box ou safeBox.
Informe align conforme o alinhamento visual original (left, center ou right) e angle em graus conforme a inclinação real das linhas. Não aumente, desloque ou redesenhe o balão.
Frase cortada entre páginas: una mentalmente, traduza a frase inteira para pt-BR natural e divida a tradução entre as duas partes proporcionalmente; continues=true na parte de cima.
bg = cor de fundo do balão atrás das letras (hex), color = cor das letras (hex). Preserve nomes próprios e o glossário. Traduções concisas para caber no mesmo espaço.
Defina needsArtworkRestore=true SOMENTE quando as próprias letras cobrem linhas do desenho, textura, padrão, degradê, personagem ou outro objeto que precisa ser reconstruído. Use false em balões e caixas com fundo uniforme, mesmo que exista arte ao redor. Não confunda borda do balão com arte atrás das letras.
Analise especialmente a BORDA INFERIOR da última imagem. trailingCut=true somente quando uma fala/narração realmente começa ou continua ali e está visivelmente cortada, exigindo a página seguinte; caso contrário false.
Retorne somente JSON: {"pages":[{"page":number,"lines":[{"original":string,"translation":string,"continues":boolean,"box":[x,y,w,h],"safeBox":[x,y,w,h],"bg":string,"color":string,"bold":boolean,"uppercase":boolean,"kind":"fala"|"pensamento"|"narração"|"grito","align":"left"|"center"|"right","angle":number,"needsArtworkRestore":boolean}]}],"summary":string,"trailingCut":boolean}. Uma entrada por página, lines vazio se não houver falas, em ordem de leitura. summary: resumo curto de história/personagens/tom para as próximas páginas.`,messages:[{role:'user',content}]});
 let text='';try{text=await result.text;}catch(e){const st=(streamErr as {statusCode?:number})?.statusCode??(e as {statusCode?:number})?.statusCode;if(st===402)throw new Error('SEM_CREDITOS: Os créditos de IA acabaram. Adicione créditos em Configurações → Planos e créditos e clique em Traduzir capítulo para continuar.');if(st===429)throw new Error('Muitas solicitações à IA ao mesmo tempo. Tente novamente em instantes.');throw new Error('A IA não respondeu a esta leitura.');}const match=text.match(/\{[\s\S]*\}/);if(!match)throw new Error('A IA não conseguiu analisar o capítulo.');
 return z.object({pages:z.array(z.object({page:z.number(),lines:z.array(lineSchema).catch([]).transform((ls)=>ls.filter((l)=>l.box[2]>=3&&l.box[3]>=3))})),summary:z.string().catch(''),trailingCut:z.boolean().catch(false)}).parse(JSON.parse(match[0]));
});

export const getAiAccount = createServerFn({ method: 'GET' }).handler(async () => ({ ownOpenAI: usingOwnOpenAI() }));
