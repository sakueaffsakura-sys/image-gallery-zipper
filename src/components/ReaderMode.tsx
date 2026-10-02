import { Pencil, X } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

type ReaderItem = { id: string; url: string; dataUrl?: string; edited?: boolean };

export function ReaderMode({ items, onClose, onEdit }: { items: ReaderItem[]; onClose: () => void; onEdit: (id: string) => void }) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  return <div className="reader-shell" role="dialog" aria-label="Modo leitura">
    <header className="reader-header">
      <div><strong>Modo leitura</strong><span>{items.length} páginas</span></div>
      <div className="flex items-center gap-2">
        <span className="reader-toggle">Capítulo contínuo</span>
        <Button variant="ghost" size="icon" aria-label="Fechar modo leitura" onClick={onClose}><X size={20}/></Button>
      </div>
    </header>
    <div className="reader-pages">{items.map((item, index) => <figure key={item.id}>
      <img src={item.dataUrl ?? item.url} alt={`Página ${index + 1}`}/>
      <span className="reader-page-number">{index + 1}</span>
      <Button className="reader-edit" variant="secondary" size="icon" aria-label={`Editar página ${index + 1}`} title={`Editar página ${index + 1}`} onClick={() => onEdit(item.id)}><Pencil size={16}/></Button>
    </figure>)}</div>
  </div>;
}