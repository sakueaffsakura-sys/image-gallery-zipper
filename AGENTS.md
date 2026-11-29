<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep the chapter editor as one continuous vertical page stream with only the active page mounted as an editable canvas, because this preserves editing performance while maintaining reading context.

- Chapter automation reads all pages together (batched with overlap) to get per-page text boxes and translations, then letters pages client-side on canvas instead of regenerating pages with an image model, because full-page AI redraws distort art and break seams between pages.

- AI-matched Google Fonts are cached as font data in the locked `font_library` table and loaded through server functions, because identified fonts must be reusable across browsers without exposing database writes.

- Automation classifies lettering backgrounds and sends only complex artwork crops to image restoration, then composites only the text core before client-side lettering, because flat balloons need no generative redraw and neighboring art must remain unchanged.

- "Sign in with ChatGPT" stays behind `CHATGPT_LOGIN_AVAILABLE` in src/lib/ai-provider.ts until OpenAI grants this app access; no fake login.
- Text AI uses the user's OPENAI_API_KEY (model OPENAI_MODEL, default gpt-5) when set, else gateway openai/gpt-6-astra; see src/lib/ai-text.server.ts. Image restoration stays on the gateway.
