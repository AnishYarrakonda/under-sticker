import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";

export default function Popover({ label, className, onClear, children }: { label: ReactNode; className: string; onClear?: () => void; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div className="pop" ref={box}>
      <button ref={button} className={className} aria-expanded={open} onClick={() => setOpen(!open)}>{label}</button>
      {onClear && <button className="clear" aria-label="Clear" onClick={onClear}><X size={14} aria-hidden /></button>}
      {open && <div className="pop-body" role="dialog">{children(() => setOpen(false))}</div>}
    </div>
  );
}
