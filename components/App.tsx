"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { logoUrl } from "../lib/assets";

// ---------------------------------------------------------------------------
// SD STORED BÁSICO — interface simples: Início, Vendas, Despesas, Fiado,
// Estoque e Mês. Visual preto limpo, botões grandes, celular e computador.
// ---------------------------------------------------------------------------

type Tab = "inicio" | "vendas" | "despesas" | "fiado" | "estoque" | "mes";

interface Sale {
  id: number; description: string; amountCents: number; paidCents: number;
  paymentMethod: string; saleDate: string; customerId: number | null;
  customerName: string | null; customerPhone: string | null;
  itemsText: string; itemsQty: number;
}
interface Expense {
  id: number; description: string; amountCents: number; category: string; expenseDate: string;
}
interface Customer {
  id: number; name: string; phone: string; owedCents: number; history: Sale[];
}
interface Product {
  id: number; name: string; quantity: number; priceCents: number | null;
  variant: string; imageUrl: string | null;
}
interface Dashboard {
  month: string; revenueCents: number; expensesCents: number;
  receivableCents: number; todaySalesCents: number;
  series: { month: string; revenueCents: number; expensesCents: number }[];
}

async function api<T>(action: string, args: Record<string, unknown> = {}): Promise<T> {
  const response = await fetch("/api/actions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, args }),
  });
  const data = (await response.json().catch(() => ({}))) as { result?: T; error?: string };
  if (!response.ok) throw new Error(data.error || "Não foi possível concluir a operação.");
  return data.result as T;
}

const brl = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function parseMoney(value: string): number {
  const clean = value.replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  const n = Number(clean);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}
const moneyInput = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const thisMonth = () => today().slice(0, 7);
const monthLabel = (month: string) =>
  new Date(`${month}-02T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
const dateLabel = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("pt-BR");
function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function maskPhone(value: string): string {
  const d = value.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

const METHOD_LABEL: Record<string, string> = {
  pix: "Pix", dinheiro: "Dinheiro", cartao: "Cartão", fiado: "Fiado",
};
const CATEGORIES = ["Aluguel", "Mercadoria", "Luz", "Internet", "Transporte", "Outro"];

function whatsLink(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, "");
  const full = digits.startsWith("55") ? digits : `55${digits}`;
  return `https://wa.me/${full}?text=${encodeURIComponent(message)}`;
}

// Redimensiona a foto no aparelho (máx. ~800px, JPEG) antes de enviar.
function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, 800 / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("Não foi possível ler a imagem."));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Não foi possível ler a imagem.")); };
    img.src = url;
  });
}

export function App() {
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>("inicio");
  const [month, setMonth] = useState(thisMonth());
  const [error, setError] = useState("");

  useEffect(() => {
    api("me").then(() => setLoggedIn(true)).catch(() => setLoggedIn(false));
  }, []);

  if (loggedIn === null) {
    return (
      <div className="login"><div className="box">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="logo" src={logoUrl} alt="SD STORED" />
        <h1>SD STORED</h1><div className="sub">Carregando…</div>
      </div></div>
    );
  }
  if (!loggedIn) return <Login onDone={() => setLoggedIn(true)} />;

  const tabs: { id: Tab; label: string }[] = [
    { id: "inicio", label: "Início" },
    { id: "vendas", label: "Vendas" },
    { id: "despesas", label: "Despesas" },
    { id: "fiado", label: "Fiado" },
    { id: "estoque", label: "Estoque" },
    { id: "mes", label: "Mês" },
  ];

  return (
    <div>
      <header className="topbar">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoUrl} alt="SD STORED" />
        <div>
          <h1>SD STORED</h1>
          <div className="sub">Controle da loja</div>
        </div>
        <div className="spacer" />
        <button
          className="btn ghost small"
          onClick={async () => { await api("logout").catch(() => {}); setLoggedIn(false); }}
        >
          Sair
        </button>
      </header>

      <nav className="tabs">
        {tabs.map((t) => (
          <button key={t.id} className={tab === t.id ? "active" : ""} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>

      <main className="wrap">
        {error && <div className="error" onClick={() => setError("")}>{error}</div>}
        {tab === "inicio" && <Inicio month={month} setError={setError} />}
        {tab === "vendas" && <Vendas month={month} setMonth={setMonth} setError={setError} />}
        {tab === "despesas" && <Despesas month={month} setMonth={setMonth} setError={setError} />}
        {tab === "fiado" && <Fiado setError={setError} />}
        {tab === "estoque" && <Estoque setError={setError} />}
        {tab === "mes" && <Mes month={month} setMonth={setMonth} setError={setError} />}
      </main>
    </div>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      await api("login", { email, password });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "E-mail ou senha incorretos.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <form className="box" onSubmit={submit}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="logo" src={logoUrl} alt="SD STORED" />
        <h1>SD STORED</h1>
        <div className="sub">Entre para controlar sua loja</div>
        {error && <div className="error">{error}</div>}
        <div className="field">
          <label>E-mail</label>
          <input
            type="email" value={email} onChange={(e) => setEmail(e.target.value)}
            autoCapitalize="none" autoCorrect="off" autoComplete="username"
            placeholder="Seu e-mail" required
          />
        </div>
        <div className="field">
          <label>Senha</label>
          <div className="row" style={{ flexWrap: "nowrap" }}>
            <input
              type={show ? "text" : "password"} value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoCapitalize="none" autoCorrect="off" autoComplete="current-password"
              placeholder="Sua senha" required style={{ flex: 1 }}
            />
            <button type="button" className="btn ghost" onClick={() => setShow(!show)}>
              {show ? "Ocultar" : "Mostrar"}
            </button>
          </div>
        </div>
        <button className="btn block" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</button>
      </form>
    </div>
  );
}

function Modal({ title, onClose, children }: {
  title: string; onClose: () => void; children: React.ReactNode;
}) {
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}

function Confirm({ text, onCancel, onConfirm }: {
  text: string; onCancel: () => void; onConfirm: () => void;
}) {
  return (
    <Modal title="Tem certeza?" onClose={onCancel}>
      <p style={{ lineHeight: 1.5 }}>{text}</p>
      <div className="row" style={{ marginTop: 18 }}>
        <button className="btn ghost" style={{ flex: 1 }} onClick={onCancel}>Cancelar</button>
        <button className="btn danger" style={{ flex: 1 }} onClick={onConfirm}>Apagar</button>
      </div>
    </Modal>
  );
}

function MonthNav({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  return (
    <div className="month-nav">
      <button className="btn ghost small" onClick={() => setMonth(shiftMonth(month, -1))}>‹ Anterior</button>
      <div className="name">{monthLabel(month)}</div>
      <button className="btn ghost small" onClick={() => setMonth(shiftMonth(month, 1))}>Próximo ›</button>
    </div>
  );
}

function useDashboard(month: string, setError: (s: string) => void) {
  const [data, setData] = useState<Dashboard | null>(null);
  useEffect(() => {
    api<Dashboard>("dashboard", { month })
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Erro ao carregar."));
  }, [month, setError]);
  return data;
}

function SummaryCards({ data }: { data: Dashboard }) {
  const profit = data.revenueCents - data.expensesCents;
  return (
    <div className="cards">
      <div className="card"><div className="label">Faturamento do mês</div>
        <div className="value green">{brl(data.revenueCents)}</div></div>
      <div className="card"><div className="label">Despesas do mês</div>
        <div className="value red">{brl(data.expensesCents)}</div></div>
      <div className="card"><div className="label">Lucro do mês</div>
        <div className={`value ${profit >= 0 ? "green" : "red"}`}>{brl(profit)}</div></div>
      <div className="card"><div className="label">A receber no fiado</div>
        <div className="value amber">{brl(data.receivableCents)}</div></div>
      <div className="card"><div className="label">Vendas de hoje</div>
        <div className="value">{brl(data.todaySalesCents)}</div></div>
    </div>
  );
}

function Inicio({ month, setError }: { month: string; setError: (s: string) => void }) {
  const data = useDashboard(month, setError);
  if (!data) return <div className="empty">Carregando…</div>;
  return (
    <div>
      <h2 className="section" style={{ textTransform: "capitalize" }}>{monthLabel(month)}</h2>
      <SummaryCards data={data} />
      <p className="muted">
        Use as abas abaixo para anotar vendas e despesas, controlar o fiado e o estoque.
      </p>
    </div>
  );
}

function Mes({ month, setMonth, setError }: {
  month: string; setMonth: (m: string) => void; setError: (s: string) => void;
}) {
  const data = useDashboard(month, setError);
  const max = Math.max(1, ...(data?.series.flatMap((s) => [s.revenueCents, s.expensesCents]) ?? [1]));
  return (
    <div>
      <MonthNav month={month} setMonth={setMonth} />
      {!data ? <div className="empty">Carregando…</div> : (
        <>
          <SummaryCards data={data} />
          <h2 className="section">Últimos 6 meses</h2>
          <div className="card">
            <div className="chart">
              {data.series.map((s) => (
                <div className="col" key={s.month}>
                  <div className="bars">
                    <div className="bar rev" style={{ height: `${(s.revenueCents / max) * 130}px` }} />
                    <div className="bar exp" style={{ height: `${(s.expensesCents / max) * 130}px` }} />
                  </div>
                  <div className="mlabel">
                    {new Date(`${s.month}-02T12:00:00`).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")}
                  </div>
                </div>
              ))}
            </div>
            <div className="legend">
              <span><span className="dot" style={{ background: "#22c55e" }} />Faturamento</span>
              <span><span className="dot" style={{ background: "#ef4444" }} />Despesas</span>
            </div>
            <div className="list" style={{ marginTop: 16 }}>
              {[...data.series].reverse().map((s) => (
                <div className="row" key={s.month} style={{ justifyContent: "space-between" }}>
                  <span style={{ textTransform: "capitalize" }}>{monthLabel(s.month)}</span>
                  <span className="muted">
                    <span className="green">{brl(s.revenueCents)}</span> ·{" "}
                    <span className="red">{brl(s.expensesCents)}</span> ·{" "}
                    <strong className={s.revenueCents - s.expensesCents >= 0 ? "green" : "red"}>
                      {brl(s.revenueCents - s.expensesCents)}
                    </strong>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// --- Vendas -----------------------------------------------------------------
function Vendas({ month, setMonth, setError }: {
  month: string; setMonth: (m: string) => void; setError: (s: string) => void;
}) {
  const [sales, setSales] = useState<Sale[]>([]);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Sale | "new" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Sale | null>(null);

  const load = useCallback(() => {
    api<{ sales: Sale[] }>("listSales", { month, search })
      .then((r) => setSales(r.sales))
      .catch((err) => setError(err instanceof Error ? err.message : "Erro ao carregar vendas."));
  }, [month, search, setError]);
  useEffect(load, [load]);

  return (
    <div>
      <MonthNav month={month} setMonth={setMonth} />
      <div className="row" style={{ margin: "12px 0" }}>
        <input className="search" style={{ flex: 1 }} placeholder="Buscar venda ou cliente…"
          value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className="btn" onClick={() => setEditing("new")}>+ Nova venda</button>
      </div>
      {sales.length === 0 ? <div className="empty">Nenhuma venda neste mês.</div> : (
        <div className="list two">
          {sales.map((sale) => (
            <div className="item" key={sale.id}>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <div className="title">{sale.description || "Venda"}</div>
                <div className="amount green">{brl(sale.amountCents)}</div>
              </div>
              <div className="meta">
                {dateLabel(sale.saleDate)} · {METHOD_LABEL[sale.paymentMethod] ?? sale.paymentMethod}
                {sale.customerName && <> · {sale.customerName}</>}
                {sale.paymentMethod === "fiado" && sale.paidCents < sale.amountCents && (
                  <> · <span className="amber">falta {brl(sale.amountCents - sale.paidCents)}</span></>
                )}
                {sale.itemsText && <><br />Peças: {sale.itemsText}{sale.itemsQty > 0 && ` (${sale.itemsQty} peças)`}</>}
              </div>
              <div className="actions">
                <button className="btn ghost small" onClick={() => setEditing(sale)}>Editar</button>
                <button className="btn ghost small" onClick={() => setConfirmDelete(sale)}>Apagar</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {editing && (
        <SaleForm sale={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }} setError={setError} />
      )}
      {confirmDelete && (
        <Confirm
          text={`Apagar a venda "${confirmDelete.description || "Venda"}" de ${brl(confirmDelete.amountCents)}?${confirmDelete.paymentMethod === "fiado" ? " A cobrança dela no fiado sai junto." : ""}`}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={async () => {
            await api("deleteSale", { id: confirmDelete.id }).catch((e) => setError(e.message));
            setConfirmDelete(null); load();
          }}
        />
      )}
    </div>
  );
}

function SaleForm({ sale, onClose, onSaved, setError }: {
  sale: Sale | null; onClose: () => void; onSaved: () => void; setError: (s: string) => void;
}) {
  const [description, setDescription] = useState(sale?.description ?? "");
  const [amount, setAmount] = useState(sale ? moneyInput(sale.amountCents) : "");
  const [method, setMethod] = useState(sale?.paymentMethod ?? "pix");
  const [date, setDate] = useState(sale?.saleDate ?? today());
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerId, setCustomerId] = useState<string>(
    sale?.customerId ? String(sale.customerId) : "",
  );
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [itemsText, setItemsText] = useState(sale?.itemsText ?? "");
  const [itemsQty, setItemsQty] = useState(sale?.itemsQty ? String(sale.itemsQty) : "");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ customers: Customer[] }>("listCustomers")
      .then((r) => setCustomers(r.customers)).catch(() => {});
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const base = {
        description, amountCents: parseMoney(amount), paymentMethod: method,
        saleDate: date, itemsText, itemsQty: Number(itemsQty) || 0,
      };
      if (sale) {
        await api("updateSale", {
          ...base, id: sale.id, paidCents: sale.paidCents,
          customerId: customerId ? Number(customerId) : null,
        });
      } else if (method === "fiado" && customerId === "new") {
        await api("addSale", {
          ...base,
          newCustomer: { name: newName, phone: newPhone, itemsText, itemsQty: Number(itemsQty) || 0 },
        });
      } else {
        await api("addSale", { ...base, customerId: customerId ? Number(customerId) : null });
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar a venda.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={sale ? "Editar venda" : "Nova venda"} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="field"><label>Descrição / peça</label>
          <input value={description} onChange={(e) => setDescription(e.target.value)}
            placeholder="Ex.: Camiseta gola polo" /></div>
        <div className="grid2">
          <div className="field"><label>Valor (R$)</label>
            <input value={amount} onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal" placeholder="0,00" required /></div>
          <div className="field"><label>Data</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></div>
        </div>
        <div className="field"><label>Pagamento</label>
          <select value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="pix">Pix</option>
            <option value="dinheiro">Dinheiro</option>
            <option value="cartao">Cartão</option>
            <option value="fiado">Fiado</option>
          </select></div>
        {method === "fiado" && (
          <>
            <div className="field"><label>Cliente do fiado</label>
              <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} required>
                <option value="">Escolha o cliente…</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                {!sale && <option value="new">+ Cadastrar cliente novo</option>}
              </select></div>
            {customerId === "new" && (
              <div className="grid2">
                <div className="field"><label>Nome</label>
                  <input value={newName} onChange={(e) => setNewName(e.target.value)} required /></div>
                <div className="field"><label>Número do WhatsApp</label>
                  <input value={newPhone} onChange={(e) => setNewPhone(maskPhone(e.target.value))}
                    inputMode="tel" placeholder="(89) 99999-9999" /></div>
              </div>
            )}
            <div className="field"><label>Quais peças ele pegou?</label>
              <input value={itemsText} onChange={(e) => setItemsText(e.target.value)}
                placeholder="Ex.: 2 camisetas, 1 bermuda" /></div>
            <div className="field"><label>Quantidade de peças</label>
              <input value={itemsQty} onChange={(e) => setItemsQty(e.target.value.replace(/\D/g, ""))}
                inputMode="numeric" placeholder="0" /></div>
          </>
        )}
        <div className="row">
          <button type="button" className="btn ghost" style={{ flex: 1 }} onClick={onClose}>Cancelar</button>
          <button className="btn" style={{ flex: 1 }} disabled={busy}>{busy ? "Salvando…" : "Salvar venda"}</button>
        </div>
      </form>
    </Modal>
  );
}

// --- Despesas ---------------------------------------------------------------
function Despesas({ month, setMonth, setError }: {
  month: string; setMonth: (m: string) => void; setError: (s: string) => void;
}) {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [editing, setEditing] = useState<Expense | "new" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Expense | null>(null);

  const load = useCallback(() => {
    api<{ expenses: Expense[] }>("listExpenses", { month })
      .then((r) => setExpenses(r.expenses))
      .catch((err) => setError(err instanceof Error ? err.message : "Erro ao carregar despesas."));
  }, [month, setError]);
  useEffect(load, [load]);

  const total = expenses.reduce((sum, e) => sum + e.amountCents, 0);

  return (
    <div>
      <MonthNav month={month} setMonth={setMonth} />
      <div className="row" style={{ margin: "12px 0", justifyContent: "space-between" }}>
        <div className="muted">Total do mês: <strong className="red">{brl(total)}</strong></div>
        <button className="btn" onClick={() => setEditing("new")}>+ Nova despesa</button>
      </div>
      {expenses.length === 0 ? <div className="empty">Nenhuma despesa neste mês.</div> : (
        <div className="list two">
          {expenses.map((expense) => (
            <div className="item" key={expense.id}>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <div className="title">{expense.description || "Despesa"}</div>
                <div className="amount red">{brl(expense.amountCents)}</div>
              </div>
              <div className="meta">{dateLabel(expense.expenseDate)} · {expense.category}</div>
              <div className="actions">
                <button className="btn ghost small" onClick={() => setEditing(expense)}>Editar</button>
                <button className="btn ghost small" onClick={() => setConfirmDelete(expense)}>Apagar</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {editing && (
        <ExpenseForm expense={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }} setError={setError} />
      )}
      {confirmDelete && (
        <Confirm
          text={`Apagar a despesa "${confirmDelete.description || "Despesa"}" de ${brl(confirmDelete.amountCents)}?`}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={async () => {
            await api("deleteExpense", { id: confirmDelete.id }).catch((e) => setError(e.message));
            setConfirmDelete(null); load();
          }}
        />
      )}
    </div>
  );
}

function ExpenseForm({ expense, onClose, onSaved, setError }: {
  expense: Expense | null; onClose: () => void; onSaved: () => void; setError: (s: string) => void;
}) {
  const [description, setDescription] = useState(expense?.description ?? "");
  const [amount, setAmount] = useState(expense ? moneyInput(expense.amountCents) : "");
  const [category, setCategory] = useState(expense?.category ?? "Outro");
  const [date, setDate] = useState(expense?.expenseDate ?? today());
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const args = { description, amountCents: parseMoney(amount), category, expenseDate: date };
      if (expense) await api("updateExpense", { ...args, id: expense.id });
      else await api("addExpense", args);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar a despesa.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={expense ? "Editar despesa" : "Nova despesa"} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="field"><label>Descrição</label>
          <input value={description} onChange={(e) => setDescription(e.target.value)}
            placeholder="Ex.: Aluguel da loja" /></div>
        <div className="grid2">
          <div className="field"><label>Valor (R$)</label>
            <input value={amount} onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal" placeholder="0,00" required /></div>
          <div className="field"><label>Data</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></div>
        </div>
        <div className="field"><label>Categoria</label>
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select></div>
        <div className="row">
          <button type="button" className="btn ghost" style={{ flex: 1 }} onClick={onClose}>Cancelar</button>
          <button className="btn" style={{ flex: 1 }} disabled={busy}>{busy ? "Salvando…" : "Salvar despesa"}</button>
        </div>
      </form>
    </Modal>
  );
}

// --- Fiado ------------------------------------------------------------------
function Fiado({ setError }: { setError: (s: string) => void }) {
  const [view, setView] = useState<"cobrancas" | "clientes">("cobrancas");
  const [charges, setCharges] = useState<Sale[]>([]);
  const [total, setTotal] = useState(0);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [paying, setPaying] = useState<Sale | null>(null);
  const [newCustomer, setNewCustomer] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [confirmDeleteCharge, setConfirmDeleteCharge] = useState<Sale | null>(null);
  const [confirmDeleteCustomer, setConfirmDeleteCustomer] = useState<Customer | null>(null);
  const [openHistory, setOpenHistory] = useState<number | null>(null);

  const load = useCallback(() => {
    api<{ charges: Sale[]; totalCents: number }>("listCharges")
      .then((r) => { setCharges(r.charges); setTotal(r.totalCents); })
      .catch((err) => setError(err instanceof Error ? err.message : "Erro ao carregar cobranças."));
    api<{ customers: Customer[] }>("listCustomers")
      .then((r) => setCustomers(r.customers))
      .catch((err) => setError(err instanceof Error ? err.message : "Erro ao carregar clientes."));
  }, [setError]);
  useEffect(load, [load]);

  return (
    <div>
      <div className="row" style={{ margin: "16px 0 4px" }}>
        <button className={`btn small ${view === "cobrancas" ? "" : "ghost"}`}
          onClick={() => setView("cobrancas")}>Cobranças</button>
        <button className={`btn small ${view === "clientes" ? "" : "ghost"}`}
          onClick={() => setView("clientes")}>Clientes</button>
        <div className="spacer" />
        <button className="btn" onClick={() => setNewCustomer(true)}>+ Novo cliente</button>
      </div>

      {view === "cobrancas" && (
        <>
          <p className="muted">Total a receber: <strong className="amber">{brl(total)}</strong></p>
          {charges.length === 0 ? <div className="empty">Ninguém devendo no fiado. 🎉</div> : (
            <div className="list two">
              {charges.map((charge) => {
                const owed = charge.amountCents - charge.paidCents;
                const message =
                  `Olá, ${charge.customerName ?? ""}! Aqui é da SD STORED. ` +
                  `Passando para lembrar do valor de ${brl(owed)} referente ` +
                  `${charge.itemsText ? `às peças (${charge.itemsText}) ` : ""}` +
                  `compradas no fiado em ${dateLabel(charge.saleDate)}. ` +
                  `Quando puder, me avisa para combinarmos o pagamento. Obrigado!`;
                return (
                  <div className="item" key={charge.id}>
                    <div className="row" style={{ justifyContent: "space-between" }}>
                      <div className="title">{charge.customerName ?? "Cliente"}</div>
                      <div className="amount amber">{brl(owed)}</div>
                    </div>
                    <div className="meta">
                      {dateLabel(charge.saleDate)} · total {brl(charge.amountCents)}
                      {charge.paidCents > 0 && <> · já pagou {brl(charge.paidCents)}</>}
                      {charge.itemsText && <><br />Peças: {charge.itemsText}{charge.itemsQty > 0 && ` (${charge.itemsQty} peças)`}</>}
                      {charge.customerPhone && <><br />{maskPhone(charge.customerPhone)}</>}
                    </div>
                    <div className="actions">
                      <button className="btn small" onClick={() => setPaying(charge)}>Registrar pagamento</button>
                      {charge.customerPhone && (
                        <a className="btn small whats" style={{ textDecoration: "none" }}
                          href={whatsLink(charge.customerPhone, message)}
                          target="_blank" rel="noreferrer">Cobrar no WhatsApp</a>
                      )}
                      <button className="btn ghost small" onClick={() => setConfirmDeleteCharge(charge)}>Apagar</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {view === "clientes" && (
        customers.length === 0 ? <div className="empty">Nenhum cliente do fiado cadastrado.</div> : (
          <div className="list two">
            {customers.map((customer) => (
              <div className="item" key={customer.id}>
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <div className="title">{customer.name}</div>
                  <div className={`amount ${customer.owedCents > 0 ? "amber" : "green"}`}>
                    {customer.owedCents > 0 ? `deve ${brl(customer.owedCents)}` : "em dia"}
                  </div>
                </div>
                <div className="meta">{customer.phone ? maskPhone(customer.phone) : "Sem WhatsApp"}</div>
                <div className="actions">
                  <button className="btn ghost small"
                    onClick={() => setOpenHistory(openHistory === customer.id ? null : customer.id)}>
                    {openHistory === customer.id ? "Fechar histórico" : "Histórico"}
                  </button>
                  <button className="btn ghost small" onClick={() => setEditingCustomer(customer)}>Editar</button>
                  <button className="btn ghost small" onClick={() => setConfirmDeleteCustomer(customer)}>Apagar</button>
                </div>
                {openHistory === customer.id && (
                  <div className="list">
                    {customer.history.length === 0
                      ? <div className="muted">Sem compras registradas.</div>
                      : customer.history.map((sale) => (
                        <div className="meta" key={sale.id} style={{ borderTop: "1px solid #232326", paddingTop: 8 }}>
                          {dateLabel(sale.saleDate)} · {sale.description || "Fiado"} · {brl(sale.amountCents)}
                          {sale.paymentMethod === "fiado" && sale.paidCents < sale.amountCents
                            ? <> · <span className="amber">falta {brl(sale.amountCents - sale.paidCents)}</span></>
                            : <> · <span className="green">pago</span></>}
                          {sale.itemsText && <><br />Peças: {sale.itemsText}{sale.itemsQty > 0 && ` (${sale.itemsQty} peças)`}</>}
                        </div>
                      ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      )}

      {paying && (
        <PayForm charge={paying} onClose={() => setPaying(null)}
          onSaved={() => { setPaying(null); load(); }} setError={setError} />
      )}
      {newCustomer && (
        <CustomerForm customer={null} onClose={() => setNewCustomer(false)}
          onSaved={() => { setNewCustomer(false); load(); }} setError={setError} />
      )}
      {editingCustomer && (
        <CustomerForm customer={editingCustomer} onClose={() => setEditingCustomer(null)}
          onSaved={() => { setEditingCustomer(null); load(); }} setError={setError} />
      )}
      {confirmDeleteCharge && (
        <Confirm
          text={`Apagar a cobrança de ${confirmDeleteCharge.customerName ?? "cliente"} (${brl(confirmDeleteCharge.amountCents - confirmDeleteCharge.paidCents)} em aberto)?`}
          onCancel={() => setConfirmDeleteCharge(null)}
          onConfirm={async () => {
            await api("deleteSale", { id: confirmDeleteCharge.id }).catch((e) => setError(e.message));
            setConfirmDeleteCharge(null); load();
          }}
        />
      )}
      {confirmDeleteCustomer && (
        <Confirm
          text={`Apagar o cliente ${confirmDeleteCustomer.name}? As compras e cobranças dele no fiado saem junto.`}
          onCancel={() => setConfirmDeleteCustomer(null)}
          onConfirm={async () => {
            await api("deleteCustomer", { id: confirmDeleteCustomer.id }).catch((e) => setError(e.message));
            setConfirmDeleteCustomer(null); load();
          }}
        />
      )}
    </div>
  );
}

function PayForm({ charge, onClose, onSaved, setError }: {
  charge: Sale; onClose: () => void; onSaved: () => void; setError: (s: string) => void;
}) {
  const owed = charge.amountCents - charge.paidCents;
  const [amount, setAmount] = useState(moneyInput(owed));
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await api("registerChargePayment", { saleId: charge.id, amountCents: parseMoney(amount) });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao registrar o pagamento.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Pagamento de ${charge.customerName ?? "cliente"}`} onClose={onClose}>
      <form onSubmit={submit}>
        <p className="muted">Em aberto: <strong className="amber">{brl(owed)}</strong>.
          Informe quanto ele pagou agora (pode ser parcial).</p>
        <div className="field"><label>Valor recebido (R$)</label>
          <input value={amount} onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal" required /></div>
        <div className="row">
          <button type="button" className="btn ghost" style={{ flex: 1 }} onClick={onClose}>Cancelar</button>
          <button className="btn" style={{ flex: 1 }} disabled={busy}>{busy ? "Salvando…" : "Registrar"}</button>
        </div>
      </form>
    </Modal>
  );
}

function CustomerForm({ customer, onClose, onSaved, setError }: {
  customer: Customer | null; onClose: () => void; onSaved: () => void; setError: (s: string) => void;
}) {
  const [name, setName] = useState(customer?.name ?? "");
  const [phone, setPhone] = useState(customer ? maskPhone(customer.phone) : "");
  const [amount, setAmount] = useState("");
  const [itemsText, setItemsText] = useState("");
  const [itemsQty, setItemsQty] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      if (customer) {
        await api("updateCustomer", { id: customer.id, name, phone });
      } else {
        await api("addCustomer", {
          name, phone, amountCents: parseMoney(amount),
          itemsText, itemsQty: Number(itemsQty) || 0,
        });
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar o cliente.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={customer ? "Editar cliente" : "Novo cliente do fiado"} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="field"><label>Nome</label>
          <input value={name} onChange={(e) => setName(e.target.value)} required /></div>
        <div className="field"><label>Número do WhatsApp</label>
          <input value={phone} onChange={(e) => setPhone(maskPhone(e.target.value))}
            inputMode="tel" placeholder="(89) 99999-9999" /></div>
        {!customer && (
          <>
            <div className="field"><label>Valor (R$)</label>
              <input value={amount} onChange={(e) => setAmount(e.target.value)}
                inputMode="decimal" placeholder="0,00" /></div>
            <div className="field"><label>Quais peças ele pegou?</label>
              <input value={itemsText} onChange={(e) => setItemsText(e.target.value)}
                placeholder="Ex.: 2 camisetas, 1 bermuda" /></div>
            <div className="field"><label>Quantidade de peças</label>
              <input value={itemsQty} onChange={(e) => setItemsQty(e.target.value.replace(/\D/g, ""))}
                inputMode="numeric" placeholder="0" /></div>
          </>
        )}
        <div className="row">
          <button type="button" className="btn ghost" style={{ flex: 1 }} onClick={onClose}>Cancelar</button>
          <button className="btn" style={{ flex: 1 }} disabled={busy}>{busy ? "Salvando…" : "Salvar cliente"}</button>
        </div>
      </form>
    </Modal>
  );
}

// --- Estoque ----------------------------------------------------------------
function Estoque({ setError }: { setError: (s: string) => void }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Product | null>(null);

  const load = useCallback(() => {
    api<{ products: Product[] }>("listProducts", { search })
      .then((r) => setProducts(r.products))
      .catch((err) => setError(err instanceof Error ? err.message : "Erro ao carregar o estoque."));
  }, [search, setError]);
  useEffect(load, [load]);

  async function adjust(product: Product, delta: number) {
    setProducts((prev) => prev.map((p) =>
      p.id === product.id ? { ...p, quantity: Math.max(0, p.quantity + delta) } : p));
    await api("adjustProductQuantity", { id: product.id, delta })
      .catch((err) => { setError(err.message); load(); });
  }

  return (
    <div>
      <div className="row" style={{ margin: "16px 0 12px" }}>
        <input className="search" style={{ flex: 1 }} placeholder="Buscar peça…"
          value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className="btn" onClick={() => setEditing("new")}>+ Nova peça</button>
      </div>
      {products.length === 0 ? <div className="empty">Nenhuma peça no estoque.</div> : (
        <div className="list two">
          {products.map((product) => (
            <div className="item" key={product.id}>
              <div className="row" style={{ alignItems: "flex-start" }}>
                {product.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="thumb" src={product.imageUrl} alt={product.name} />
                )}
                <div style={{ flex: 1 }}>
                  <div className="title">
                    {product.name}{" "}
                    {product.quantity <= 2 && <span className="badge low">estoque baixo</span>}
                  </div>
                  <div className="meta">
                    {product.variant && <>{product.variant} · </>}
                    {product.priceCents != null && <>{brl(product.priceCents)} · </>}
                    {product.quantity} em estoque
                  </div>
                </div>
              </div>
              <div className="actions">
                <button className="btn ghost small" onClick={() => adjust(product, -1)}>−</button>
                <button className="btn ghost small" onClick={() => adjust(product, 1)}>+</button>
                <button className="btn ghost small" onClick={() => setEditing(product)}>Editar</button>
                <button className="btn ghost small" onClick={() => setConfirmDelete(product)}>Apagar</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {editing && (
        <ProductForm product={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }} setError={setError} />
      )}
      {confirmDelete && (
        <Confirm
          text={`Apagar a peça "${confirmDelete.name}" do estoque?`}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={async () => {
            await api("deleteProduct", { id: confirmDelete.id }).catch((e) => setError(e.message));
            setConfirmDelete(null); load();
          }}
        />
      )}
    </div>
  );
}

function ProductForm({ product, onClose, onSaved, setError }: {
  product: Product | null; onClose: () => void; onSaved: () => void; setError: (s: string) => void;
}) {
  const [name, setName] = useState(product?.name ?? "");
  const [quantity, setQuantity] = useState(product ? String(product.quantity) : "1");
  const [price, setPrice] = useState(
    product?.priceCents != null ? moneyInput(product.priceCents) : "",
  );
  const [variant, setVariant] = useState(product?.variant ?? "");
  const [imageUrl, setImageUrl] = useState<string | null>(product?.imageUrl ?? null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function pickImage(file: File | undefined) {
    if (!file) return;
    try {
      setImageUrl(await compressImage(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível ler a imagem.");
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const args = {
        name, quantity: Number(quantity) || 0,
        priceCents: price.trim() ? parseMoney(price) : null,
        variant, imageUrl,
      };
      if (product) await api("updateProduct", { ...args, id: product.id });
      else await api("addProduct", args);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar a peça.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={product ? "Editar peça" : "Nova peça"} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="field"><label>Foto da peça</label>
          {imageUrl ? (
            <div className="row">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="thumb" src={imageUrl} alt="Foto da peça" />
              <button type="button" className="btn ghost small" onClick={() => fileRef.current?.click()}>
                Trocar foto
              </button>
              <button type="button" className="btn ghost small" onClick={() => setImageUrl(null)}>
                Remover
              </button>
            </div>
          ) : (
            <button type="button" className="btn ghost block" onClick={() => fileRef.current?.click()}>
              + Adicionar foto da galeria ou arquivos
            </button>
          )}
          <input ref={fileRef} type="file" accept="image/*" hidden
            onChange={(e) => pickImage(e.target.files?.[0])} />
        </div>
        <div className="field"><label>Nome da peça</label>
          <input value={name} onChange={(e) => setName(e.target.value)}
            placeholder="Ex.: Camiseta gola polo" required /></div>
        <div className="grid2">
          <div className="field"><label>Quantidade</label>
            <input value={quantity} onChange={(e) => setQuantity(e.target.value.replace(/\D/g, ""))}
              inputMode="numeric" /></div>
          <div className="field"><label>Preço de venda (R$, opcional)</label>
            <input value={price} onChange={(e) => setPrice(e.target.value)}
              inputMode="decimal" placeholder="0,00" /></div>
        </div>
        <div className="field"><label>Tamanho / cor (opcional)</label>
          <input value={variant} onChange={(e) => setVariant(e.target.value)}
            placeholder="Ex.: M, preto" /></div>
        <div className="row">
          <button type="button" className="btn ghost" style={{ flex: 1 }} onClick={onClose}>Cancelar</button>
          <button className="btn" style={{ flex: 1 }} disabled={busy}>{busy ? "Salvando…" : "Salvar peça"}</button>
        </div>
      </form>
    </Modal>
  );
}
