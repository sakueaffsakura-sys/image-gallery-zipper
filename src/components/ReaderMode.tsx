import { ChevronLeft, ChevronRight, Pencil, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

type ReaderItem = { id: string; url: string; dataUrl?: string; edited?: boolean };

export function ReaderMode({ items, onClose, onEdit }: { items: ReaderItem[]; onClose: () => void; onEdit: (id: string) => void }) {
  const [page, setPage] = useState(0);
  const [continuous, setContinuous] = useState(true);
  useEffect(() => {
    const close = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  return <div className="reader-shell" role="dialog" aria-label="Modo leitura">
    <header className="reader-header">
      <div><strong>Modo leitura</strong><span>{items.length} páginas</span></div>
      <div className="flex items-center gap-2">
        <label className="reader-toggle"><input type="checkbox" checked={continuous} onChange={event => setContinuous(event.target.checked)}/> Rolagem contínua</label>
        <Button variant="ghost" size="icon" aria-label="Fechar modo leitura" onClick={onClose}><X size={20}/></Button>
      </div>
    </header>
    {continuous ? <div className="reader-pages">{items.map((item, index) => <figure key={item.id}>
      <img src={item.dataUrl ?? item.url} alt={`Página ${index + 1}`}/>
      <figcaption><span>Página {index + 1}</span><Button variant="ghost" size="sm" onClick={() => onEdit(item.id)}><Pencil size={14}/> Revisar</Button></figcaption>
    </figure>)}</div> : <div className="reader-single">
      <Button variant="ghost" size="icon" aria-label="Página anterior" disabled={page === 0} onClick={() => setPage(value => Math.max(0, value - 1))}><ChevronLeft/></Button>
      <figure><img src={items[page]?.dataUrl ?? items[page]?.url} alt={`Página ${page + 1}`}/><figcaption>Página {page + 1} de {items.length}</figcaption></figure>
      <Button variant="ghost" size="icon" aria-label="Próxima página" disabled={page >= items.length - 1} onClick={() => setPage(value => Math.min(items.length - 1, value + 1))}><ChevronRight/></Button>
    </div>}
  </div>;
}