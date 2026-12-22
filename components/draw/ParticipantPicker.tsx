import { ChevronUp, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Participant } from "@/lib/draw/types";

export default function ParticipantPicker({ people, selected, onPick }: {
  people: Participant[];
  selected?: Participant;
  onPick: (id: string) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const term = query.trim().toLowerCase();
  const results = term ? people.filter((p) => p.name.toLowerCase().includes(term)) : people;

  return (
    <div ref={root} className="person-picker"
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button type="button" className="person-trigger" ref={trigger}
        aria-expanded={open} onClick={() => { setQuery(""); setOpen(!open); }}>
        <span>{selected ? selected.name : "เลือกชื่อคนจับฉลาก"}</span>
        <ChevronUp size={17} />
      </button>
      {open && (
        <div className="person-menu">
          <label>
            <Search size={16} />
            <input autoFocus type="search" value={query} onChange={(e) => setQuery(e.target.value)}
              aria-label="ค้นหาคนจับฉลาก" placeholder="ค้นหาชื่อ" />
          </label>
          <div className="person-list">
            {results.map((p) => (
              <button key={p.id} type="button" onClick={() => {
                onPick(p.id);
                setOpen(false);
                trigger.current?.focus();
              }}>
                {p.name}
              </button>
            ))}
            {!results.length && <p className="p-3 text-sm">ไม่พบรายชื่อ</p>}
          </div>
        </div>
      )}
    </div>
  );
}
