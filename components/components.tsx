import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X, Search, Inbox } from "lucide-react";
import { moneyText, parseMoney } from "./lib";

export const NotifyCtx = createContext<(message: string, kind?: "success" | "error") => void>(() => {});
export const useNotify = () => useContext(NotifyCtx);

export function Modal({ title, onClose, children, wide }: {
  title: string; onClose: () => void; children: ReactNode; wide?: boolean;
}) {
  // Portal para o body: sem isso, a animação (transform) da página faz o
  // modal "fixed" abrir cortado e já rolado no celular.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`sheet-up panel panel-glow max-h-[92dvh] w-full overflow-y-auto rounded-b-none p-5 pb-safe sm:rounded-b-[14px] ${wide ? "sm:max-w-3xl" : "sm:max-w-xl"}`}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="btn-ghost !min-h-9 !px-2.5">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold text-[#c4cede]">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-[var(--dim)]">{hint}</span> : null}
    </label>
  );
}

export function MoneyInput({ value, onChange, ariaLabel }: {
  value: number; onChange: (cents: number) => void; ariaLabel: string;
}) {
  // Texto local controlado: o campo nunca remonta enquanto a pessoa digita
  // (a versão anterior trocava a `key` ao sair do zero e o foco "saía" do
  // campo na primeira tecla). Só sincroniza de fora quando não está focado.
  const [text, setText] = useState(() => moneyText(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(moneyText(value));
  }, [value]);
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-[var(--dim)]">R$</span>
      <input
        className="input tnum !pl-11"
        inputMode="decimal"
        aria-label={ariaLabel}
        placeholder="0,00"
        value={text}
        onFocus={() => { focused.current = true; }}
        onBlur={() => {
          focused.current = false;
          const cents = parseMoney(text);
          onChange(cents);
          setText(moneyText(cents));
        }}
        onChange={(e) => {
          setText(e.target.value);
          onChange(parseMoney(e.target.value));
        }}
      />
    </div>
  );
}

/**
 * Campo de quantidade: apagar tudo deixa o campo vazio de verdade
 * (o "0" não fica preso na tela). Vazio vale 0; o 0 cinza é só o
 * texto de exemplo (placeholder).
 */
export function NumberInput({ value, onChange, ariaLabel, placeholder = "0", max }: {
  value: number; onChange: (value: number) => void; ariaLabel: string;
  placeholder?: string; max?: number;
}) {
  const [text, setText] = useState(() => (value ? String(value) : ""));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(value ? String(value) : "");
  }, [value]);
  return (
    <input
      className="input tnum"
      type="number"
      inputMode="numeric"
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={text}
      onFocus={() => { focused.current = true; }}
      onBlur={() => {
        focused.current = false;
        const parsed = Math.max(0, Math.floor(Number(text) || 0));
        onChange(max !== undefined ? Math.min(max, parsed) : parsed);
        setText(parsed ? String(max !== undefined ? Math.min(max, parsed) : parsed) : "");
      }}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^\d]/g, "");
        setText(raw);
        const parsed = raw === "" ? 0 : Math.max(0, Math.floor(Number(raw) || 0));
        onChange(max !== undefined ? Math.min(max, parsed) : parsed);
      }}
    />
  );
}

export function SearchInput({ value, onChange, placeholder }: {
  value: string; onChange: (v: string) => void; placeholder: string;
}) {
  return (
    <div className="relative min-w-0 flex-1">
      <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
      <input className="input !pl-10" value={value} onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder} aria-label={placeholder} />
    </div>
  );
}

export function Empty({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full border border-[var(--border)] bg-white/[.03] text-[var(--accent2)]">
        <Inbox size={26} />
      </span>
      <p className="font-display text-base font-bold">{title}</p>
      <p className="max-w-sm text-sm text-[var(--dim)]">{text}</p>
      {action}
    </div>
  );
}

export function Kpi({ label, value, sub, tone }: {
  label: string; value: string; sub?: string; tone?: "blue" | "green" | "amber" | "red";
}) {
  const colors = { blue: "text-[var(--accent2)]", green: "text-emerald-400", amber: "text-amber-400", red: "text-red-400" };
  return (
    <div className="panel p-4">
      <p className="text-xs font-bold uppercase tracking-wide text-[var(--dim)]">{label}</p>
      <p className={`font-display tnum mt-1.5 truncate text-xl font-extrabold sm:text-2xl ${tone ? colors[tone] : ""}`}>{value}</p>
      {sub ? <p className="mt-1 text-xs leading-snug text-[var(--dim)]">{sub}</p> : null}
    </div>
  );
}

export function StatusChip({ status }: { status: string }) {
  const map: Record<string, string> = {
    pendente: "bg-amber-500/15 text-amber-300 border border-amber-500/40",
    parcial: "bg-cyan-500/15 text-cyan-300 border border-cyan-500/40",
    pago: "bg-emerald-500/15 text-emerald-300 border border-emerald-500/40",
    paga: "bg-emerald-500/15 text-emerald-300 border border-emerald-500/40",
    vencido: "bg-red-500/15 text-red-300 border border-red-500/40",
    vencida: "bg-red-500/15 text-red-300 border border-red-500/40",
    concluida: "bg-emerald-500/15 text-emerald-300 border border-emerald-500/40",
    cancelada: "bg-red-500/15 text-red-300 border border-red-500/40",
    cancelado: "bg-red-500/15 text-red-300 border border-red-500/40",
  };
  const labels: Record<string, string> = {
    pendente: "Pendente", parcial: "Parcial", pago: "Pago", paga: "Paga",
    vencido: "Vencido", vencida: "Vencida", concluida: "Concluída",
    cancelada: "Cancelada", cancelado: "Cancelado",
  };
  return <span className={`chip ${map[status] ?? "bg-white/10 text-white"}`}>{labels[status] ?? status}</span>;
}

export function Confirm({ title, text, confirmLabel, onConfirm, onClose, danger }: {
  title: string; text: string; confirmLabel: string;
  onConfirm: () => void; onClose: () => void; danger?: boolean;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-sm leading-relaxed text-[#c4cede]">{text}</p>
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" className="btn-ghost" onClick={onClose}>Voltar</button>
        <button type="button" className={danger ? "btn-danger" : "btn-primary"} onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </Modal>
  );
}

export function FormActions({ onCancel, submitLabel, busy }: {
  onCancel: () => void; submitLabel: string; busy?: boolean;
}) {
  return (
    <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button type="button" className="btn-ghost" onClick={onCancel}>Cancelar</button>
      <button type="submit" className="btn-primary" disabled={busy}>
        {busy ? "Salvando…" : submitLabel}
      </button>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, active, onChange }: {
  tabs: { key: T; label: string }[]; active: T; onChange: (key: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="tablist">
      {tabs.map((tab) => (
        <button key={tab.key} type="button" role="tab" aria-selected={active === tab.key}
          className="tab-btn" data-active={active === tab.key} onClick={() => onChange(tab.key)}>
          {tab.label}
        </button>
      ))}
    </div>
  );
}
