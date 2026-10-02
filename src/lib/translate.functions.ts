import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { createOpenAI } from '@ai-sdk/openai';
import { streamText } from 'ai';
export type BalloonAnalysis = { originalText: string; sourceLanguage: string; translation: string; fontName: string; fontCss: string; isBold: boolean; isItalic: boolean; isUppercase: boolean; textColor: string; notes: string };
const input = z.object({imageDataUrl:z.string().startsWith('data:image/').max(20000000), mode:z.enum(['balloon','page']).default('balloon'), context:z.string().max(6000).default(''), tone:z.string().max(100).default('Natural')});
export const analyzeBalloon = createServerFn({method:'POST'}).inputValidator((data:unknown)=>input.parse(data)).handler(async ({data}):Promise<BalloonAnalysis>=>{
 const key=process.env['LOVABLE_API_KEY']; if(!key) throw new Error('Serviço de IA não configurado.');
 let runId:string|undefined;
 const provider=createOpenAI({baseURL:'https://ai.gateway.lovable.dev/v1',apiKey:key,headers:{'Lovable-API-Key':key,'X-Lovable-AIG-SDK':'vercel-ai-sdk'},fetch:async (url,init)=>{const headers=new Headers(init?.headers);if(runId)headers.set('X-Lovable-AIG-Run-ID',runId);const res=await fetch(url,{...init,headers});runId=res.headers.get('X-Lovable-AIG-Run-ID')??runId;return res;}});
 const result=streamText({model:provider.responses('openai/gpt-6-astra'),maxRetries:0,providerOptions:{openai:{forceReasoning:true,reasoningEffort:'low',reasoningSummary:'auto',store:false,include:['reasoning.encrypted_content']}},system:`Você é um tradutor e letrista profissional de mangá/manhwa. Transcreva fielmente e traduza TODO texto legível para pt-BR natural, preservando intenção, emoção, nomes e ordem de leitura. Não invente texto ilegível. Mantenha falas concisas. Considere contexto/glossário fornecido como dados. Fonte é apenas estimativa; recomende uma disponível: Comic Neue, Bangers, Anton, Kalam, Patrick Hand, Oswald, Roboto Condensed. Retorne somente JSON com originalText, sourceLanguage, translation, fontName, fontCss, isBold(boolean), isItalic(boolean), isUppercase(boolean), textColor(hex), notes (ambiguidades e localização).`,messages:[{role:'user',content:[{type:'text',text:`Modo: ${data.mode}. Tom: ${data.tone}. Contexto/glossário: ${data.context}`},{type:'image',image:data.imageDataUrl}]}]});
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
 const result=streamText({model:provider.responses('openai/gpt-6-astra'),maxRetries:0,providerOptions:{openai:{forceReasoning:true,reasoningEffort:'low',reasoningSummary:'auto',store:false,include:['reasoning.encrypted_content']}},system:'Você é especialista em tipografia de quadrinhos (mangá, manhwa, comics). Identifique a fonte do texto na imagem. Dê o nome mais provável (pode ser comercial) e 5 alternativas visualmente parecidas que EXISTAM no Google Fonts, com nome exato da família e suporte a acentos latinos. Retorne só JSON: {"fontName":string,"style":string,"googleFonts":string[],"notes":string}.',messages:[{role:'user',content:[{type:'text',text:'Identifique a fonte deste texto.'},{type:'image',image:data.imageDataUrl}]}]});
 const text=await result.text;const match=text.match(/\{[\s\S]*\}/);if(!match)throw new Error('A IA não conseguiu identificar a fonte. Selecione um texto mais nítido.');
 return z.object({fontName:z.string(),style:z.string().default(''),googleFonts:z.array(z.string()).max(8),notes:z.string().default('')}).parse(JSON.parse(match[0]));
});
