# Área "Conta de IA" (pronta para o login do ChatGPT)

## O que o usuário verá
- Novo botão "Conta de IA" no menu lateral do painel.
- Uma janela mostrando:
  - Conta em uso agora: "Créditos do site" (ativo), com o aviso de créditos esgotados quando acontecer.
  - Cartão "Entrar com ChatGPT" com o selo "Em breve" e botão desativado, explicando que a OpenAI ainda não liberou esse login para este site.
  - Link "Avise-me quando liberar" (só guarda a preferência no navegador).
- Quando o erro de créditos esgotados aparecer na automação, a mensagem ganha um botão "Ver conta de IA".

## O que NÃO muda
- Tradução, automação e restauração continuam usando os créditos atuais.
- Nenhum login falso: o botão só funciona quando a OpenAI liberar.

## Detalhes técnicos
- Novo `src/components/AiAccountDialog.tsx` (dialog, tema preto/roxo).
- `src/lib/ai-provider.ts`: tipo `AiProvider = 'lovable' | 'chatgpt'`, constante `CHATGPT_LOGIN_AVAILABLE = false`; ponto único onde o login será ligado depois.
- `src/routes/index.tsx`: botão na sidebar, estado do dialog, botão no status de `SEM_CREDITOS`.
- Registrar regra no AGENTS.md: o login ChatGPT fica atrás de `CHATGPT_LOGIN_AVAILABLE` até a OpenAI liberar acesso.
