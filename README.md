# ZipShot Studio

Estúdio no navegador para montar, traduzir e exportar capítulos de mangá, manhwa e comics.

## O que faz

- **Importar páginas**: cole links de imagens, um link de API JSON (ou o próprio JSON), envie imagens ou um arquivo **.cbz / .zip** (lê o ComicInfo.xml para nome da obra e capítulo).
- **Organizar**: arraste para reordenar, ordene por nome, selecione e remova páginas.
- **Traduzir com IA**: lê o capítulo 2 páginas por vez (3 quando uma fala é cortada), traduz para pt-BR, apaga só o texto original e escreve a tradução no balão. Arte atrás das letras é reconstruída só onde precisa.
- **Glossário por obra**: termos fixos valem para todos os capítulos da mesma obra.
- **Editor e modo leitura**: revise e ajuste balão por balão.
- **Exportar**: ZIP, CBZ ou PDF, gerados no próprio navegador.

Projetos ficam salvos no navegador (IndexedDB).

## Rodar localmente

```sh
bun install
bun run dev
```

Variáveis de ambiente no servidor:

| Variável | Uso |
| --- | --- |
| `LOVABLE_API_KEY` | Gateway de IA (tradução e restauração de arte) |
| `OPENAI_API_KEY` | Opcional: usa sua própria conta OpenAI para a tradução |
| `OPENAI_MODEL` | Opcional: modelo OpenAI (padrão `gpt-5`) |

## Segurança

Links enviados pelo usuário são baixados pelo servidor com `src/lib/safe-fetch.server.ts`, que aceita só http(s), bloqueia endereços internos/privados, limita tamanho e tempo de resposta e confere cada redirecionamento.
