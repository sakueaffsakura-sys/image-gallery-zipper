import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useServerFn } from "@tanstack/react-start";
import { getAiAccount } from "@/lib/translate.functions";
import { CHATGPT_LOGIN_AVAILABLE, NOTIFY_KEY } from "@/lib/ai-provider";

export function AiAccountDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [notify, setNotify] = useState(false);
  const fetchAcc = useServerFn(getAiAccount);
  const [own, setOwn] = useState(false);
  useEffect(() => { if (open) void fetchAcc().then((r) => setOwn(r.ownOpenAI)).catch(() => {}); }, [open, fetchAcc]);
  useEffect(() => { setNotify(localStorage.getItem(NOTIFY_KEY) === "1"); }, []);
  const toggle = () => { const v = !notify; setNotify(v); localStorage.setItem(NOTIFY_KEY, v ? "1" : "0"); };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Conta de IA</DialogTitle>
          <DialogDescription>Escolha de onde vêm os créditos usados na tradução e na automação.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className={`rounded-lg border p-3 ${own ? "border-primary/60 bg-primary/10" : "border-border"}`}>
            <div className="flex items-center justify-between gap-2"><strong>Sua chave OpenAI</strong><span className={`rounded px-2 py-0.5 text-xs ${own ? "bg-primary text-primary-foreground" : "bg-muted"}`}>{own ? "Em uso" : "Não configurada"}</span></div>
            <p className="mt-1 text-sm text-muted-foreground">Leitura e tradução usam sua conta OpenAI (cobrança pelo uso, separada do Plus). Restauração de arte continua com os créditos do site.</p>
          </div>
          <div className={`rounded-lg border p-3 ${!own ? "border-primary/60 bg-primary/10" : "border-border"}`}>
            <div className="flex items-center justify-between gap-2"><strong>Créditos do site</strong>{!own && <span className="rounded bg-primary px-2 py-0.5 text-xs text-primary-foreground">Em uso</span>}</div>
            <p className="mt-1 text-sm text-muted-foreground">Se os créditos acabarem, a automação para e avisa. Tudo que já foi traduzido fica salvo.</p>
          </div>
          <div className="rounded-lg border border-border p-3 opacity-90">
            <div className="flex items-center justify-between gap-2"><strong>Entrar com ChatGPT</strong><span className="rounded bg-muted px-2 py-0.5 text-xs">Em breve</span></div>
            <p className="mt-1 text-sm text-muted-foreground">Usar sua assinatura ChatGPT Plus. A OpenAI ainda não liberou esse login para este site; o botão será ativado quando liberar.</p>
            <Button className="mt-3 w-full" disabled={!CHATGPT_LOGIN_AVAILABLE}>Entrar com ChatGPT</Button>
            <button type="button" className="mt-2 text-sm text-primary underline" onClick={toggle}>{notify ? "✓ Você será avisado quando liberar" : "Avise-me quando liberar"}</button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
