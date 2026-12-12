import { useMemo, useState } from "react";
import {
AlertTriangle, Bell, CheckCheck, Download, FileSpreadsheet, KeyRound, Landmark, Mail,
MessageCircle, PackageCheck, Pencil, Plus, RefreshCcw, ShieldCheck, Trash2, Upload,
} from "lucide-react";
import { api } from "./api";
import { useAction, stockTotal, variantsOf, type ViewProps } from "./common";
import { Confirm, Empty, Field, FormActions, Kpi, Modal, MoneyInput, NumberInput, StatusChip, Tabs, useNotify } from "./components";
import {
addDays, brl, buildPdfBlob, dateStrOf, financeStats, firstName, fmtDate, fmtDateTime,
isOverdue, n, PAYMENT_LABELS, periodRange, s, saveFile, toCsv, todayStr,
whatsLink, type Row,
} from "./lib";
import { goalProgress } from "./views-sales";


// ---------------- Fornecedores e compras ----------------
export function Suppliers(props: ViewProps) {
  const { data, token } = props;
  const [tab, setTab] = useState<"fornecedores" | "compras">("fornecedores");
  const [showSupplier, setShowSupplier] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Row | null>(null);
  const [showPurchase, setShowPurchase] = useState(false);
  const receive = useAction((id: number) => api.receivePurchase({ token, id }), "Mercadoria recebida e estoque atualizado.");

  return (
    <div className="fade-up space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">Fornecedores e compras</h1>
          <p className="text-sm text-[var(--dim)]">Cadastro de fornecedores e compras de mercadorias.</p>
        </div>
        {tab === "fornecedores"
          ? <button type="button" className="btn-primary" onClick={() => { setEditingSupplier(null); setShowSupplier(true); }}><Plus size={18} /> Novo fornecedor</button>
          : <button type="button" className="btn-primary" onClick={() => setShowPurchase(true)}><Plus size={18} /> Nova compra</button>}
      </div>
      <Tabs tabs={[{ key: "fornecedores", label: "Fornecedores" }, { key: "compras", label: "Compras de mercadorias" }]}
        active={tab} onChange={setTab} />

      {tab === "fornecedores" ? (
        <section className="panel overflow-hidden">
          {(data.suppliers ?? []).length === 0 ? (
            <Empty title="Nenhum fornecedor cadastrado" text="Cadastre os fornecedores da loja para registrar compras de mercadorias."
              action={<button type="button" className="btn-primary mt-2" onClick={() => setShowSupplier(true)}><Plus size={17} /> Novo fornecedor</button>} />
          ) : (
            <ul className="divide-y divide-[rgba(28,39,64,.6)]">
              {(data.suppliers ?? []).map((sup) => {
                const phone = s(sup.whatsapp) || s(sup.phone);
                const purchases = (data.purchases ?? []).filter((p) => n(p.supplier_id) === n(sup.id));
                return (
                  <li key={n(sup.id)} className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <p className="font-bold">{s(sup.name)}</p>
                      <p className="text-xs text-[var(--dim)]">
                        {[s(sup.contact_name), phone, s(sup.document), s(sup.address)].filter(Boolean).join(" · ") || "Sem contato"}
                        {purchases.length ? ` · ${purchases.length} compra(s)` : ""}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {phone && (
                        <a className="btn-whats !min-h-9 !px-2.5" aria-label={`WhatsApp de ${s(sup.name)}`} target="_blank" rel="noreferrer"
                          href={whatsLink(phone, `Olá! Aqui é da SD STORED. Gostaria de falar sobre mercadorias.`)}>
                          <MessageCircle size={16} />
                        </a>
                      )}
                      <button type="button" className="btn-ghost !min-h-9 !px-2.5" aria-label={`Editar ${s(sup.name)}`}
                        onClick={() => { setEditingSupplier(sup); setShowSupplier(true); }}>
                        <Pencil size={15} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : (
        <section className="panel overflow-hidden">
          {(data.purchases ?? []).length === 0 ? (
            <Empty title="Nenhuma compra registrada" text="Registre compras de mercadorias e confirme o recebimento para dar entrada no estoque."
              action={<button type="button" className="btn-primary mt-2" onClick={() => setShowPurchase(true)}><Plus size={17} /> Nova compra</button>} />
          ) : (
            <ul className="divide-y divide-[rgba(28,39,64,.6)]">
              {(data.purchases ?? []).map((p) => {
                const items = (data.purchaseItems ?? []).filter((i) => n(i.purchase_id) === n(p.id));
                return (
                  <li key={n(p.id)} className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-bold">Compra #{n(p.id)} — {s(p.supplier_name) || "Fornecedor"}</p>
                        <p className="text-sm text-[var(--dim)]">
                          {items.map((i) => `${n(i.quantity)}x ${s(i.description)}`).join(", ")}
                        </p>
                        <p className="text-xs text-[var(--dim)]">
                          {fmtDate(s(p.purchase_date))} · {PAYMENT_LABELS[s(p.payment_method)] ?? s(p.payment_method)} ·
                          pagamento {s(p.payment_status) === "pago" ? "pago" : "pendente"} ·
                          {n(p.received) === 1 ? " mercadoria recebida" : " aguardando recebimento"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <strong className="tnum">{brl(n(p.total_cents))}</strong>
                        <StatusChip status={s(p.payment_status) === "pago" ? "pago" : "pendente"} />
                      </div>
                    </div>
                    {n(p.received) === 0 && (
                      <button type="button" className="btn-success mt-3 !min-h-9 text-sm" onClick={() => receive.mutate(n(p.id))}>
                        <PackageCheck size={15} /> Confirmar recebimento (entra no estoque)
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {showSupplier && <SupplierForm {...props} editing={editingSupplier} onClose={() => setShowSupplier(false)} />}
      {showPurchase && <PurchaseForm {...props} onClose={() => setShowPurchase(false)} />}
    </div>
  );
}

function SupplierForm({ token, editing, onClose }: ViewProps & { editing: Row | null; onClose: () => void }) {
  const notify = useNotify();
  const [form, setForm] = useState({
    name: editing ? s(editing.name) : "", contactName: editing ? s(editing.contact_name) : "",
    phone: editing ? s(editing.phone) : "", whatsapp: editing ? s(editing.whatsapp) : "",
    address: editing ? s(editing.address) : "", document: editing ? s(editing.document) : "",
    notes: editing ? s(editing.notes) : "",
  });
  const save = useAction(
    () => api.saveSupplier({ token, id: editing ? n(editing.id) : null, ...form }),
    editing ? "Fornecedor atualizado." : "Fornecedor cadastrado.",
    () => onClose(),
  );
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));
  return (
    <Modal title={editing ? "Editar fornecedor" : "Novo fornecedor"} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        if (form.name.trim().length < 2) { notify("Informe o nome da empresa fornecedora.", "error"); return; }
        save.mutate(undefined as never);
      }}>
        <Field label="Nome da empresa *"><input className="input" value={form.name} onChange={set("name")} aria-label="Nome da empresa" /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Responsável"><input className="input" value={form.contactName} onChange={set("contactName")} aria-label="Responsável" /></Field>
          <Field label="CPF ou CNPJ"><input className="input" value={form.document} onChange={set("document")} aria-label="CPF ou CNPJ" /></Field>
          <Field label="Telefone"><input className="input" value={form.phone} onChange={set("phone")} aria-label="Telefone" inputMode="tel" /></Field>
          <Field label="WhatsApp"><input className="input" value={form.whatsapp} onChange={set("whatsapp")} aria-label="WhatsApp" inputMode="tel" /></Field>
        </div>
        <Field label="Endereço"><input className="input" value={form.address} onChange={set("address")} aria-label="Endereço" /></Field>
        <Field label="Observações"><input className="input" value={form.notes} onChange={set("notes")} aria-label="Observações" /></Field>
        <FormActions onCancel={onClose} submitLabel={editing ? "Salvar alterações" : "Cadastrar fornecedor"} busy={save.isPending} />
      </form>
    </Modal>
  );
}

interface PurchaseItemDraft {
  productId: number | null; variantId: number | null; description: string;
  size: string; color: string; quantity: number; unitCostCents: number;
}

function PurchaseForm({ data, token, onClose }: ViewProps & { onClose: () => void }) {
  const notify = useNotify();
  const [supplierId, setSupplierId] = useState<number | null>(null);
  const [supplierName, setSupplierName] = useState("");
  const [date, setDate] = useState(todayStr());
  const [method, setMethod] = useState("pix");
  const [paymentStatus, setPaymentStatus] = useState<"pago" | "pendente">("pendente");
  const [received, setReceived] = useState(false);
  const [items, setItems] = useState<PurchaseItemDraft[]>([]);
  const [pick, setPick] = useState("");
  const [manualDesc, setManualDesc] = useState("");
  const [manualCost, setManualCost] = useState(0);
  const create = useAction(
    () => api.createPurchase({
      token, supplierId, supplierName, purchaseDate: date, paymentMethod: method,
      paymentStatus, received, notes: "", items: items.map((i) => ({ ...i })),
    }),
    "Compra registrada.",
    () => onClose(),
  );
  const total = items.reduce((sum, i) => sum + i.quantity * i.unitCostCents, 0);
  const products = (data.products ?? []).filter((p) => n(p.archived) === 0);

  return (
    <Modal title="Nova compra de mercadorias" onClose={onClose} wide>
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        if (items.length === 0) { notify("Adicione pelo menos um item à compra.", "error"); return; }
        if (items.some((i) => i.quantity < 1)) { notify("Informe a quantidade de cada item da compra.", "error"); return; }
        if (!supplierId && !supplierName.trim()) { notify("Informe o fornecedor.", "error"); return; }
        create.mutate(undefined as never);
      }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Fornecedor cadastrado">
            <select className="input" aria-label="Fornecedor cadastrado" value={supplierId ?? ""}
              onChange={(e) => setSupplierId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Informar nome abaixo</option>
              {(data.suppliers ?? []).map((sup) => <option key={n(sup.id)} value={n(sup.id)}>{s(sup.name)}</option>)}
            </select>
          </Field>
          <Field label="Nome do fornecedor">
            <input className="input" value={supplierName} onChange={(e) => setSupplierName(e.target.value)}
              aria-label="Nome do fornecedor" disabled={supplierId !== null} />
          </Field>
        </div>
        <Field label="Adicionar produto do estoque (entra na variação escolhida)">
          <select className="input" aria-label="Adicionar produto" value={pick}
            onChange={(e) => {
              const product = products.find((p) => n(p.id) === Number(e.target.value));
              if (!product) return;
              const variants = variantsOf(data, product.id);
              const first = variants[0];
              setItems((prev) => [...prev, {
                productId: n(product.id), variantId: first ? n(first.id) : null,
                description: s(product.name), size: first ? s(first.size) : "", color: first ? s(first.color) : "",
                quantity: 1, unitCostCents: n(product.cost_cents),
              }]);
              setPick("");
            }}>
            <option value="">Selecionar produto…</option>
            {products.map((p) => <option key={n(p.id)} value={n(p.id)}>{s(p.name)}{s(p.category) ? ` (${s(p.category)})` : ""}</option>)}
          </select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end">
          <Field label="Item manual">
            <input className="input" value={manualDesc} onChange={(e) => setManualDesc(e.target.value)} aria-label="Item manual" placeholder="Descrição da mercadoria" />
          </Field>
          <Field label="Custo unitário"><MoneyInput value={manualCost} onChange={setManualCost} ariaLabel="Custo unitário" /></Field>
          <button type="button" className="btn-ghost" onClick={() => {
            if (!manualDesc.trim()) { notify("Descreva o item.", "error"); return; }
            setItems((prev) => [...prev, {
              productId: null, variantId: null, description: manualDesc.trim(), size: "", color: "",
              quantity: 1, unitCostCents: manualCost,
            }]);
            setManualDesc(""); setManualCost(0);
          }}><Plus size={16} /> Adicionar</button>
        </div>
        {items.length > 0 && (
          <ul className="space-y-2">
            {items.map((item, index) => {
              const variants = item.productId ? variantsOf(data, item.productId) : [];
              return (
                <li key={index} className="rounded-xl border border-[var(--border)] bg-white/[.02] p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold">{item.description}</p>
                    <button type="button" aria-label="Remover item" className="text-red-300"
                      onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}><Trash2 size={16} /></button>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {variants.length > 0 && (
                      <Field label="Tamanho / cor">
                        <select className="input !min-h-10" aria-label="Tamanho e cor" value={item.variantId ?? ""}
                          onChange={(e) => {
                            const v = variants.find((x) => n(x.id) === Number(e.target.value));
                            setItems((prev) => prev.map((x, i) => i === index
                              ? { ...x, variantId: v ? n(v.id) : null, size: v ? s(v.size) : "", color: v ? s(v.color) : "" } : x));
                          }}>
                          {variants.map((v) => (
                            <option key={n(v.id)} value={n(v.id)}>
                              {[s(v.color) ? `Cores: ${s(v.color)}` : "", s(v.size) ? `Tamanhos: ${s(v.size)}` : ""].filter(Boolean).join(" · ") || "Único"}
                            </option>
                          ))}
                        </select>
                      </Field>
                    )}
                    <Field label="Quantidade">
                      <NumberInput value={item.quantity} ariaLabel="Quantidade" max={100000}
                        onChange={(quantity) => setItems((prev) => prev.map((x, i) => i === index ? { ...x, quantity } : x))} />
                    </Field>
                    <Field label="Custo unitário">
                      <MoneyInput value={item.unitCostCents} ariaLabel="Custo unitário"
                        onChange={(cents) => setItems((prev) => prev.map((x, i) => i === index ? { ...x, unitCostCents: cents } : x))} />
                    </Field>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Data da compra"><input className="input" type="date" value={date} aria-label="Data da compra" onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Forma de pagamento">
            <select className="input" aria-label="Forma de pagamento" value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="pix">Pix</option><option value="dinheiro">Dinheiro</option>
              <option value="boleto">Boleto</option><option value="credito">Cartão de crédito</option>
            </select>
          </Field>
          <Field label="Pagamento">
            <select className="input" aria-label="Status do pagamento" value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value as typeof paymentStatus)}>
              <option value="pendente">Pendente</option>
              <option value="pago">Pago (lança em despesas)</option>
            </select>
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={received} onChange={(e) => setReceived(e.target.checked)} className="h-5 w-5 accent-[#0a84ff]" />
          Mercadoria já recebida (dá entrada no estoque agora)
        </label>
        <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-white/[.02] px-4 py-3">
          <span className="text-sm text-[var(--dim)]">Total da compra</span>
          <strong className="font-display tnum text-xl">{brl(total)}</strong>
        </div>
        <FormActions onCancel={onClose} submitLabel="Registrar compra" busy={create.isPending} />
      </form>
    </Modal>
  );
}

// ---------------- Trocas e devoluções ----------------
export function Exchanges(props: ViewProps) {
  const { data, token } = props;
  const [showForm, setShowForm] = useState(false);
  const labels: Record<string, string> = { troca: "Troca", devolucao: "Devolução", reembolso: "Reembolso", credito: "Crédito" };
  return (
    <div className="fade-up space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">Trocas e devoluções</h1>
          <p className="text-sm text-[var(--dim)]">Histórico preservado, com ajuste de estoque e financeiro.</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setShowForm(true)}>
          <RefreshCcw size={17} /> Registrar troca
        </button>
      </div>
      <section className="panel overflow-hidden">
        {(data.exchanges ?? []).length === 0 ? (
          <Empty title="Nenhuma troca registrada" text="Registre trocas, devoluções, reembolsos e créditos concedidos aos clientes."
            action={<button type="button" className="btn-primary mt-2" onClick={() => setShowForm(true)}><Plus size={17} /> Registrar troca</button>} />
        ) : (
          <ul className="divide-y divide-[rgba(28,39,64,.6)]">
            {(data.exchanges ?? []).map((x) => (
              <li key={n(x.id)} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="font-bold">{labels[s(x.kind)] ?? s(x.kind)} — {s(x.customer_name) || "Cliente"}</p>
                  <p className="text-sm text-[var(--dim)]">
                    {s(x.original_text)}{s(x.replacement_text) ? ` → ${s(x.replacement_text)}` : ""}
                    {s(x.reason) ? ` · ${s(x.reason)}` : ""}
                  </p>
                  <p className="text-xs text-[var(--dim)]">{fmtDate(s(x.exchange_date))} · registrado por {s(x.created_by)}</p>
                </div>
                {n(x.amount_cents) > 0 && <strong className="tnum">{brl(n(x.amount_cents))}</strong>}
              </li>
            ))}
          </ul>
        )}
      </section>
      {showForm && <ExchangeForm {...props} onClose={() => setShowForm(false)} />}
      <span className="hidden">{token ? "" : ""}</span>
    </div>
  );
}

function ExchangeForm({ data, token, onClose }: ViewProps & { onClose: () => void }) {
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [original, setOriginal] = useState("");
  const [originalError, setOriginalError] = useState("");
  const [replacement, setReplacement] = useState("");
  const [reason, setReason] = useState("");
  const [kind, setKind] = useState<"troca" | "devolucao" | "reembolso" | "credito">("troca");
  const [amount, setAmount] = useState(0);
  const [date, setDate] = useState(todayStr());
  const [returnVariant, setReturnVariant] = useState<number | null>(null);
  const [takeVariant, setTakeVariant] = useState<number | null>(null);
  const save = useAction(
    () => api.saveExchange({
      token, customerId, customerName, saleId: null, originalText: original,
      replacementText: replacement, reason, kind, amountCents: amount, exchangeDate: date,
      returnVariantId: returnVariant, takeVariantId: takeVariant,
    }),
    "Troca registrada.",
    () => onClose(),
  );
  const variantOptions = (data.products ?? []).filter((p) => n(p.archived) === 0).flatMap((p) =>
    variantsOf(data, p.id).map((v) => ({
      id: n(v.id),
      label: `${s(p.name)} — ${[s(v.color) ? `Cores: ${s(v.color)}` : "", s(v.size) ? `Tamanhos: ${s(v.size)}` : ""].filter(Boolean).join(" · ") || "Único"} (${n(v.quantity)} peça(s))`,
    })));
  return (
    <Modal title="Registrar troca / devolução" onClose={onClose} wide>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        if (original.trim().length < 1) { setOriginalError("Informe o produto original para registrar a troca."); return; }
        save.mutate(undefined as never);
      }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Cliente cadastrado">
            <select className="input" aria-label="Cliente cadastrado" value={customerId ?? ""}
              onChange={(e) => {
                const id = e.target.value ? Number(e.target.value) : null;
                setCustomerId(id);
                const c = (data.customers ?? []).find((x) => n(x.id) === id);
                if (c) setCustomerName(s(c.name));
              }}>
              <option value="">Informar nome abaixo</option>
              {(data.customers ?? []).map((c) => <option key={n(c.id)} value={n(c.id)}>{s(c.name)}</option>)}
            </select>
          </Field>
          <Field label="Nome do cliente">
            <input className="input" value={customerName} onChange={(e) => setCustomerName(e.target.value)} aria-label="Nome do cliente" />
          </Field>
          <Field label="Tipo">
            <select className="input" aria-label="Tipo" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
              <option value="troca">Troca por outra peça</option>
              <option value="devolucao">Devolução</option>
              <option value="reembolso">Reembolso em dinheiro</option>
              <option value="credito">Crédito na loja</option>
            </select>
          </Field>
          <Field label="Data"><input className="input" type="date" value={date} aria-label="Data" onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Produto original *" hint={originalError || undefined}><input className="input" value={original} onChange={(e) => setOriginal(e.target.value)} aria-label="Produto original" placeholder="Ex.: Camiseta preta M" /></Field>
          <Field label="Produto substituído"><input className="input" value={replacement} onChange={(e) => setReplacement(e.target.value)} aria-label="Produto substituído" placeholder="Ex.: Camiseta preta G" /></Field>
          <Field label="Valor (reembolso/crédito/diferença)"><MoneyInput value={amount} onChange={setAmount} ariaLabel="Valor" /></Field>
          <Field label="Motivo"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Motivo" placeholder="Ex.: tamanho errado" /></Field>
          <Field label="Peça que volta ao estoque (opcional)">
            <select className="input" aria-label="Peça que volta ao estoque" value={returnVariant ?? ""}
              onChange={(e) => setReturnVariant(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Não movimentar</option>
              {variantOptions.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
            </select>
          </Field>
          <Field label="Peça que sai do estoque (opcional)">
            <select className="input" aria-label="Peça que sai do estoque" value={takeVariant ?? ""}
              onChange={(e) => setTakeVariant(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Não movimentar</option>
              {variantOptions.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
            </select>
          </Field>
        </div>
        <FormActions onCancel={onClose} submitLabel="Registrar" busy={save.isPending} />
      </form>
    </Modal>
  );
}

// ---------------- Caixa ----------------
export function CashRegister(props: ViewProps) {
  const { data, token } = props;
  const notify = useNotify();
  const [opening, setOpening] = useState(0);
  const [moveKind, setMoveKind] = useState<"entrada" | "retirada" | "despesa">("entrada");
  const [moveMethod, setMoveMethod] = useState<"dinheiro" | "pix" | "cartao">("dinheiro");
  const [moveAmount, setMoveAmount] = useState(0);
  const [moveDesc, setMoveDesc] = useState("");
  const [counted, setCounted] = useState(0);
  const [closing, setClosing] = useState(false);
  const [closeResult, setCloseResult] = useState<{ expected: number; diff: number } | null>(null);

  const openSession = (data.cashSessions ?? []).find((c) => !c.closed_at);
  const moves = openSession
    ? (data.cashMovements ?? []).filter((m) => n(m.cash_session_id) === n(openSession.id))
    : [];
  const receivedByMethod = useMemo(() => {
    if (!openSession) return { dinheiro: 0, pix: 0, cartao: 0 };
    const result = { dinheiro: 0, pix: 0, cartao: 0 };
    for (const p of data.payments ?? []) {
      if (n(p.reversed) !== 0 || n(p.paid_at) < n(openSession.opened_at)) continue;
      const method = s(p.method);
      if (method === "dinheiro") result.dinheiro += n(p.amount_cents);
      else if (method === "pix") result.pix += n(p.amount_cents);
      else result.cartao += n(p.amount_cents);
    }
    return result;
  }, [data, openSession]);
  const expectedCash = openSession
    ? n(openSession.opening_cents) + receivedByMethod.dinheiro
      + moves.filter((m) => s(m.method) === "dinheiro")
        .reduce((sum, m) => sum + (s(m.kind) === "entrada" ? n(m.amount_cents) : -n(m.amount_cents)), 0)
    : 0;

  const open = useAction(() => api.cashOpen({ token, openingCents: opening }), "Caixa aberto.");
  const move = useAction(
    () => api.cashMove({ token, kind: moveKind, method: moveMethod, amountCents: moveAmount, description: moveDesc }),
    "Movimentação registrada no caixa.",
    () => { setMoveAmount(0); setMoveDesc(""); },
  );
  const close = useAction(
    () => api.cashClose({ token, countedCents: counted, notes: "" }),
    "Caixa fechado.",
    (result) => { setCloseResult({ expected: result.expectedCents, diff: result.differenceCents }); setClosing(false); },
  );

  return (
    <div className="fade-up space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold">Caixa</h1>
        <p className="text-sm text-[var(--dim)]">Abertura, movimentações e fechamento do caixa da loja.</p>
      </div>

      {closeResult && (
        <section className="panel panel-glow p-5">
          <h2 className="font-display font-bold">Relatório de fechamento</h2>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
            <div><dt className="text-[var(--dim)]">Total esperado (dinheiro)</dt><dd className="tnum text-lg font-extrabold">{brl(closeResult.expected)}</dd></div>
            <div><dt className="text-[var(--dim)]">Diferença</dt>
              <dd className={`tnum text-lg font-extrabold ${closeResult.diff === 0 ? "text-emerald-300" : "text-amber-300"}`}>{brl(closeResult.diff)}</dd></div>
            <div><dt className="text-[var(--dim)]">Situação</dt>
              <dd className="font-bold">{closeResult.diff === 0 ? "Caixa conferido, sem diferença" : closeResult.diff > 0 ? "Sobra no caixa" : "Falta no caixa"}</dd></div>
          </dl>
          <button type="button" className="btn-ghost mt-4" onClick={() => setCloseResult(null)}>Entendi</button>
        </section>
      )}

      {!openSession ? (
        <section className="panel p-5">
          <h2 className="font-display mb-1 flex items-center gap-2 font-bold"><Landmark size={18} className="text-[var(--accent2)]" /> Abrir caixa</h2>
          <p className="mb-4 text-sm text-[var(--dim)]">Informe o saldo inicial em dinheiro para começar o dia.</p>
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-56"><Field label="Saldo inicial"><MoneyInput value={opening} onChange={setOpening} ariaLabel="Saldo inicial" /></Field></div>
            <button type="button" className="btn-primary" disabled={open.isPending} onClick={() => open.mutate(undefined as never)}>
              Abrir caixa
            </button>
          </div>
        </section>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Saldo inicial" value={brl(n(openSession.opening_cents))} sub={`Aberto ${fmtDateTime(n(openSession.opened_at))} por ${s(openSession.opened_by)}`} />
            <Kpi label="Recebido em dinheiro" value={brl(receivedByMethod.dinheiro)} tone="green" />
            <Kpi label="Recebido em Pix" value={brl(receivedByMethod.pix)} tone="blue" />
            <Kpi label="Recebido em cartão" value={brl(receivedByMethod.cartao)} tone="blue" />
            <Kpi label="Esperado no caixa (dinheiro)" value={brl(expectedCash)} sub="Inicial + dinheiro − retiradas/despesas" tone="amber" />
          </div>

          <section className="panel p-5">
            <h2 className="font-display mb-4 font-bold">Movimentação manual</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
              <Field label="Tipo">
                <select className="input" aria-label="Tipo de movimentação" value={moveKind} onChange={(e) => setMoveKind(e.target.value as typeof moveKind)}>
                  <option value="entrada">Entrada</option>
                  <option value="retirada">Retirada (sangria)</option>
                  <option value="despesa">Despesa paga pelo caixa</option>
                </select>
              </Field>
              <Field label="Forma">
                <select className="input" aria-label="Forma" value={moveMethod} onChange={(e) => setMoveMethod(e.target.value as typeof moveMethod)}>
                  <option value="dinheiro">Dinheiro</option>
                  <option value="pix">Pix</option>
                  <option value="cartao">Cartão</option>
                </select>
              </Field>
              <Field label="Valor"><MoneyInput value={moveAmount} onChange={setMoveAmount} ariaLabel="Valor da movimentação" /></Field>
              <Field label="Descrição">
                <input className="input" value={moveDesc} onChange={(e) => setMoveDesc(e.target.value)} aria-label="Descrição" />
              </Field>
              <button type="button" className="btn-primary" disabled={move.isPending}
                onClick={() => {
                  if (moveAmount <= 0) { notify("Informe um valor maior que zero.", "error"); return; }
                  move.mutate(undefined as never);
                }}>
                Registrar
              </button>
            </div>
            {moves.length > 0 && (
              <ul className="mt-4 divide-y divide-[rgba(28,39,64,.6)] text-sm">
                {moves.map((m) => (
                  <li key={n(m.id)} className="flex flex-wrap justify-between gap-2 py-2.5">
                    <span>
                      {s(m.kind) === "entrada" ? "Entrada" : s(m.kind) === "retirada" ? "Retirada" : "Despesa"} ·{" "}
                      {PAYMENT_LABELS[s(m.method)] ?? s(m.method)}{s(m.description) ? ` · ${s(m.description)}` : ""} · {s(m.created_by)}
                    </span>
                    <strong className={`tnum ${s(m.kind) === "entrada" ? "text-emerald-300" : "text-red-300"}`}>
                      {s(m.kind) === "entrada" ? "+" : "−"} {brl(n(m.amount_cents))}
                    </strong>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-5 border-t border-[var(--border)] pt-4">
              {!closing ? (
                <button type="button" className="btn-danger" onClick={() => setClosing(true)}>Fechar caixa</button>
              ) : (
                <div className="flex flex-wrap items-end gap-3">
                  <div className="w-56">
                    <Field label="Total contado em dinheiro">
                      <MoneyInput value={counted} onChange={setCounted} ariaLabel="Total contado" />
                    </Field>
                  </div>
                  <p className="text-sm text-[var(--dim)]">Esperado: <strong className="tnum text-white">{brl(expectedCash)}</strong></p>
                  <button type="button" className="btn-primary" disabled={close.isPending} onClick={() => close.mutate(undefined as never)}>
                    Confirmar fechamento
                  </button>
                  <button type="button" className="btn-ghost" onClick={() => setClosing(false)}>Voltar</button>
                </div>
              )}
            </div>
          </section>
        </>
      )}

      {(data.cashSessions ?? []).filter((c) => c.closed_at).length > 0 && (
        <section className="panel p-5">
          <h2 className="font-display mb-3 font-bold">Fechamentos anteriores</h2>
          <ul className="divide-y divide-[rgba(28,39,64,.6)] text-sm">
            {(data.cashSessions ?? []).filter((c) => c.closed_at).slice(0, 10).map((c) => (
              <li key={n(c.id)} className="flex flex-wrap justify-between gap-2 py-2.5">
                <span>{fmtDateTime(n(c.opened_at))} → {fmtDateTime(n(c.closed_at))} · fechado por {s(c.closed_by)}</span>
                <span className="tnum">
                  Esperado {brl(n(c.expected_cents))} · contado {brl(n(c.counted_cents))} ·{" "}
                  <strong className={n(c.counted_cents) - n(c.expected_cents) === 0 ? "text-emerald-300" : "text-amber-300"}>
                    diferença {brl(n(c.counted_cents) - n(c.expected_cents))}
                  </strong>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

// ---------------- Notificações ----------------
export interface AppNotification { key: string; title: string; text: string; tone: "red" | "amber" | "blue" | "green"; view: string }

export function buildNotifications(data: ViewProps["data"]): AppNotification[] {
  const list: AppNotification[] = [];
  const today = todayStr();
  const soon = addDays(today, 3);
  for (const d of data.debts ?? []) {
    if (!["pendente", "parcial"].includes(s(d.status))) continue;
    const remaining = n(d.total_cents) - n(d.paid_cents);
    if (isOverdue(s(d.due_date))) {
      list.push({ key: `debt-overdue-${n(d.id)}-${s(d.due_date)}`, tone: "red", view: "fiado",
        title: "Fiado vencido", text: `${s(d.customer_name)} deve ${brl(remaining)} (venceu em ${fmtDate(s(d.due_date))}).` });
    } else if (s(d.due_date) <= soon) {
      list.push({ key: `debt-soon-${n(d.id)}-${s(d.due_date)}`, tone: "amber", view: "fiado",
        title: "Fiado vencendo", text: `${s(d.customer_name)} deve ${brl(remaining)} com vencimento em ${fmtDate(s(d.due_date))}.` });
    }
  }
  for (const i of data.installments ?? []) {
    const remaining = n(i.amount_cents) - n(i.paid_cents);
    if (remaining <= 0) continue;
    if (isOverdue(s(i.due_date))) {
      list.push({ key: `inst-overdue-${n(i.id)}-${s(i.due_date)}`, tone: "red", view: "parcelas",
        title: "Parcela vencida", text: `${s(i.customer_name)} — parcela ${n(i.number)}/${n(i.total_count)} de ${brl(remaining)} venceu em ${fmtDate(s(i.due_date))}.` });
    } else if (s(i.due_date) <= soon) {
      list.push({ key: `inst-soon-${n(i.id)}-${s(i.due_date)}`, tone: "amber", view: "parcelas",
        title: "Parcela vencendo", text: `${s(i.customer_name)} — parcela ${n(i.number)}/${n(i.total_count)} de ${brl(remaining)} vence em ${fmtDate(s(i.due_date))}.` });
    }
  }
  for (const e of data.expenses ?? []) {
    if (s(e.status) === "paga" || !s(e.due_date)) continue;
    if (isOverdue(s(e.due_date))) {
      list.push({ key: `exp-overdue-${n(e.id)}-${s(e.due_date)}`, tone: "red", view: "despesas",
        title: "Despesa vencida", text: `${s(e.name)} — ${brl(n(e.amount_cents))} venceu em ${fmtDate(s(e.due_date))}.` });
    } else if (s(e.due_date) <= soon) {
      list.push({ key: `exp-soon-${n(e.id)}-${s(e.due_date)}`, tone: "amber", view: "despesas",
        title: "Despesa vencendo", text: `${s(e.name)} — ${brl(n(e.amount_cents))} vence em ${fmtDate(s(e.due_date))}.` });
    }
  }
  for (const p of data.products ?? []) {
    if (n(p.archived) === 1) continue;
    const total = stockTotal(data, p.id);
    if (total <= n(p.low_stock_threshold)) {
      list.push({ key: `stock-${n(p.id)}-${total}`, tone: total === 0 ? "red" : "amber", view: "estoque",
        title: total === 0 ? "Produto sem estoque" : "Estoque baixo",
        text: `${s(p.name)} está com ${total} peça(s).` });
    }
  }
  for (const p of data.purchases ?? []) {
    if (n(p.received) === 0) {
      list.push({ key: `purchase-${n(p.id)}`, tone: "blue", view: "fornecedores",
        title: "Compra aguardando recebimento", text: `Compra #${n(p.id)} de ${s(p.supplier_name)} (${brl(n(p.total_cents))}) ainda não entrou no estoque.` });
    }
  }
  for (const g of data.goals ?? []) {
    if (s(g.starts_on) <= today && s(g.ends_on) >= today) {
      const p = goalProgress(data, g);
      if (p.percent >= 100) {
        list.push({ key: `goal-${n(g.id)}`, tone: "green", view: "financeiro",
          title: "Meta alcançada", text: `A meta de ${brl(p.target)} foi alcançada (${brl(p.achieved)}).` });
      }
    }
  }
  const day = financeStats(data, { from: today, to: today, label: "Hoje" });
  if (day.salesCount > 0) {
    list.push({ key: `daily-${today}-${day.salesCount}`, tone: "blue", view: "dashboard",
      title: "Resumo do dia", text: `${day.salesCount} venda(s) hoje, faturamento de ${brl(day.revenue)}.` });
  }
  const order = { red: 0, amber: 1, blue: 2, green: 3 };
  return list.sort((a, b) => order[a.tone] - order[b.tone]);
}

export function Notifications({ data, token, go }: ViewProps) {
  const read = new Set((data.notificationReads ?? []).map((r) => s(r.notif_key)));
  const all = buildNotifications(data);
  const unread = all.filter((item) => !read.has(item.key));
  const mark = useAction((key: string) => api.markNotificationRead({ token, key }));
  const toneClass = {
    red: "border-red-500/40 bg-red-500/[.07]", amber: "border-amber-500/40 bg-amber-500/[.07]",
    blue: "border-[rgba(10,132,255,.4)] bg-[rgba(10,132,255,.07)]", green: "border-emerald-500/40 bg-emerald-500/[.07]",
  };
  return (
    <div className="fade-up space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">Notificações</h1>
          <p className="text-sm text-[var(--dim)]">{unread.length} não lida(s) de {all.length} aviso(s) ativo(s).</p>
        </div>
        {unread.length > 0 && (
          <button type="button" className="btn-ghost" onClick={() => unread.forEach((item) => mark.mutate(item.key))}>
            <CheckCheck size={16} /> Marcar todas como lidas
          </button>
        )}
      </div>
      {all.length === 0 ? (
        <section className="panel">
          <Empty title="Tudo em dia" text="Nenhum vencimento, atraso ou estoque baixo no momento. Os avisos aparecem aqui automaticamente." />
        </section>
      ) : (
        <ul className="space-y-3">
          {all.map((item) => {
            const isRead = read.has(item.key);
            return (
              <li key={item.key} className={`rounded-xl border p-4 ${toneClass[item.tone]} ${isRead ? "opacity-55" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 gap-3">
                    <Bell size={19} className="mt-0.5 shrink-0" />
                    <div>
                      <p className="font-bold">{item.title}{isRead ? " · lida" : ""}</p>
                      <p className="text-sm text-[#c4cede]">{item.text}</p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" className="btn-ghost !min-h-9 text-sm" onClick={() => go(item.view)}>Abrir</button>
                    {!isRead && (
                      <button type="button" className="btn-ghost !min-h-9 text-sm" onClick={() => mark.mutate(item.key)}>
                        Marcar como lida
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ---------------- Relatórios ----------------
export function Reports(props: ViewProps) {
  const { data } = props;
  const [kind, setKind] = useState("mes");
  const [customFrom, setCustomFrom] = useState(addDays(todayStr(), -29));
  const [customTo, setCustomTo] = useState(todayStr());
  const period = periodRange(kind, customFrom, customTo);
  const stats = financeStats(data, period);
  const inPeriod = (date: string) => date >= period.from && date <= period.to;
  const notify = useNotify();

  const reports: { key: string; title: string; build: () => (string | number)[][] }[] = [
    {
      key: "vendas", title: "Vendas",
      build: () => [["Venda", "Data", "Cliente", "Pagamento", "Status", "Subtotal", "Desconto", "Total"],
        ...(data.sales ?? []).filter((v) => inPeriod(dateStrOf(n(v.sold_at)))).map((v) => [
          n(v.id), fmtDateTime(n(v.sold_at)), s(v.customer_name), PAYMENT_LABELS[s(v.payment_method)] ?? s(v.payment_method),
          s(v.status), (n(v.subtotal_cents) / 100).toFixed(2), (n(v.discount_cents) / 100).toFixed(2), (n(v.total_cents) / 100).toFixed(2)])],
    },
    {
      key: "financeiro", title: "Faturamento e lucro",
      build: () => [["Indicador", "Valor (R$)"],
        ["Período", `${fmtDate(period.from)} a ${fmtDate(period.to)}`],
        ["Faturamento", (stats.revenue / 100).toFixed(2)],
        ["Recebido", (stats.received / 100).toFixed(2)],
        ["A receber", (stats.receivable / 100).toFixed(2)],
        ["Custo das mercadorias", (stats.cogs / 100).toFixed(2)],
        ["Despesas pagas", (stats.expensesPaid / 100).toFixed(2)],
        ["Lucro bruto", (stats.grossProfit / 100).toFixed(2)],
        ["Lucro líquido", (stats.netProfit / 100).toFixed(2)],
        ["Margem (%)", stats.margin.toFixed(1)]],
    },
    {
      key: "despesas", title: "Despesas",
      build: () => [["Despesa", "Categoria", "Lançamento", "Vencimento", "Status", "Valor"],
        ...(data.expenses ?? []).filter((e) => inPeriod(s(e.launched_date))).map((e) => [
          s(e.name), s(e.category), fmtDate(s(e.launched_date)), fmtDate(s(e.due_date)), s(e.status), (n(e.amount_cents) / 100).toFixed(2)])],
    },
    {
      key: "estoque", title: "Estoque",
      build: () => [["Produto", "Categoria", "Cores disponíveis", "Tamanhos disponíveis", "Peças em estoque", "Descrição"],
        ...(data.products ?? []).map((p) => {
          const variants = variantsOf(data, p.id);
          const colors = [...new Set(variants.flatMap((v) => s(v.color).split(",").map((c) => c.trim()).filter(Boolean)))];
          const sizes = [...new Set(variants.flatMap((v) => s(v.size).split(",").map((c) => c.trim()).filter(Boolean)))];
          return [s(p.name), s(p.category), colors.join(", "), sizes.join(", "),
            variants.reduce((sum, v) => sum + n(v.quantity), 0), s(p.description)];
        })],
    },
    {
      key: "clientes", title: "Clientes",
      build: () => [["Nome", "CPF", "Bairro", "Rua", "Número", "Telefone", "WhatsApp", "Cadastro"],
        ...(data.customers ?? []).map((c) => [s(c.name), s(c.cpf), s(c.neighborhood), s(c.street), s(c.house_number),
          s(c.phone), s(c.whatsapp), fmtDate(dateStrOf(n(c.created_at)))])],
    },
    {
      key: "dividas", title: "Dívidas (fiado)",
      build: () => [["Cliente", "Peças", "Compra", "Vencimento", "Total", "Pago", "Saldo", "Status"],
        ...(data.debts ?? []).map((d) => [s(d.customer_name), s(d.items_text), fmtDate(s(d.purchase_date)), fmtDate(s(d.due_date)),
          (n(d.total_cents) / 100).toFixed(2), (n(d.paid_cents) / 100).toFixed(2),
          ((n(d.total_cents) - n(d.paid_cents)) / 100).toFixed(2), s(d.status)])],
    },
    {
      key: "parcelas", title: "Parcelamentos",
      build: () => [["Cliente", "Parcela", "Vencimento", "Valor", "Pago", "Saldo"],
        ...(data.installments ?? []).map((i) => [s(i.customer_name), `${n(i.number)}/${n(i.total_count)}`, fmtDate(s(i.due_date)),
          (n(i.amount_cents) / 100).toFixed(2), (n(i.paid_cents) / 100).toFixed(2),
          ((n(i.amount_cents) - n(i.paid_cents)) / 100).toFixed(2)])],
    },
    {
      key: "recebimentos", title: "Pagamentos recebidos",
      build: () => [["Data", "Cliente", "Tipo", "Forma", "Valor", "Responsável"],
        ...(data.payments ?? []).filter((p) => n(p.reversed) === 0 && inPeriod(dateStrOf(n(p.paid_at)))).map((p) => [
          fmtDateTime(n(p.paid_at)), s(p.customer_name), s(p.kind), PAYMENT_LABELS[s(p.method)] ?? s(p.method),
          (n(p.amount_cents) / 100).toFixed(2), s(p.created_by)])],
    },
    {
      key: "fornecedores", title: "Fornecedores e compras",
      build: () => [["Compra", "Fornecedor", "Data", "Pagamento", "Recebida", "Total"],
        ...(data.purchases ?? []).map((p) => [n(p.id), s(p.supplier_name), fmtDate(s(p.purchase_date)), s(p.payment_status),
          n(p.received) === 1 ? "Sim" : "Não", (n(p.total_cents) / 100).toFixed(2)])],
    },
    {
      key: "caixa", title: "Fechamentos de caixa",
      build: () => [["Abertura", "Fechamento", "Saldo inicial", "Esperado", "Contado", "Diferença", "Responsável"],
        ...(data.cashSessions ?? []).map((c) => [fmtDateTime(n(c.opened_at)), c.closed_at ? fmtDateTime(n(c.closed_at)) : "Aberto",
          (n(c.opening_cents) / 100).toFixed(2), (n(c.expected_cents) / 100).toFixed(2),
          (n(c.counted_cents) / 100).toFixed(2), ((n(c.counted_cents) - n(c.expected_cents)) / 100).toFixed(2), s(c.closed_by)])],
    },
  ];

  const subtitle = `Período: ${fmtDate(period.from)} a ${fmtDate(period.to)} - Gerado em ${fmtDateTime(Date.now())}`;

  async function exportCsv(report: (typeof reports)[number]) {
    const result = await saveFile(
      `sd-stored-${report.key}-${todayStr()}.csv`,
      `\uFEFF${toCsv(report.build())}`,
      "text/csv;charset=utf-8",
    );
    if (result !== "cancelled") {
      notify(result === "shared"
        ? "Arquivo pronto: escolha onde salvar no celular."
        : `Relatório de ${report.title.toLowerCase()} baixado (abre no Excel).`);
    }
  }
  async function exportPdf(report: (typeof reports)[number]) {
    const blob = buildPdfBlob(`SD STORED - ${report.title}`, subtitle, [
      { title: report.title, rows: report.build() },
    ]);
    const result = await saveFile(`sd-stored-${report.key}-${todayStr()}.pdf`, blob, "application/pdf");
    if (result !== "cancelled") {
      notify(result === "shared"
        ? "PDF pronto: escolha onde salvar no celular."
        : "PDF do relatório baixado.");
    }
  }
  async function exportCompletePdf() {
    const blob = buildPdfBlob("SD STORED - Relatório completo", subtitle,
      reports.map((report) => ({ title: report.title, rows: report.build() })));
    const result = await saveFile(`sd-stored-relatorio-completo-${todayStr()}.pdf`, blob, "application/pdf");
    if (result !== "cancelled") {
      notify(result === "shared"
        ? "Relatório completo pronto: escolha onde salvar no celular."
        : "Relatório completo em PDF baixado.");
    }
  }

  return (
    <div className="fade-up space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold">Relatórios</h1>
        <p className="text-sm text-[var(--dim)]">Gere o arquivo em PDF para salvar no celular ou exporte em Excel/CSV.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Tabs tabs={[
          { key: "hoje", label: "Hoje" }, { key: "7d", label: "7 dias" }, { key: "30d", label: "30 dias" },
          { key: "mes", label: "Mês atual" }, { key: "mesAnterior", label: "Mês anterior" },
          { key: "custom", label: "Personalizado" },
        ]} active={kind} onChange={setKind} />
        {kind === "custom" && (
          <div className="flex items-center gap-2">
            <input type="date" className="input !w-auto" aria-label="Data inicial" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
            <span className="text-[var(--dim)]">até</span>
            <input type="date" className="input !w-auto" aria-label="Data final" value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
          </div>
        )}
      </div>
      <section className="panel panel-glow flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h2 className="font-display font-bold">Relatório completo do período</h2>
          <p className="mt-1 text-sm text-[var(--dim)]">
            Vendas, faturamento e lucro, despesas, estoque, clientes, fiado, parcelas e caixa em um único arquivo PDF.
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={() => void exportCompletePdf()}>
          <Download size={17} /> Salvar arquivo no celular (PDF)
        </button>
      </section>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {reports.map((report) => (
          <section key={report.key} className="panel p-4">
            <h2 className="font-display font-bold">{report.title}</h2>
            <p className="mt-1 text-sm text-[var(--dim)]">{Math.max(0, report.build().length - 1)} registro(s) no período selecionado.</p>
            <div className="mt-3 flex flex-col gap-2">
              <button type="button" className="btn-primary w-full text-sm" onClick={() => void exportPdf(report)}>
                <Download size={15} /> Salvar no celular (PDF)
              </button>
              <button type="button" className="btn-ghost w-full text-sm" onClick={() => void exportCsv(report)}>
                <FileSpreadsheet size={15} /> Excel / CSV
              </button>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

// ---------------- Funcionários ----------------
export function Users(props: ViewProps) {
  const { data, token } = props;
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const roleLabels: Record<string, string> = { admin: "Administrador", gerente: "Gerente", vendedor: "Vendedor" };
  return (
    <div className="fade-up space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">Funcionários e permissões</h1>
          <p className="text-sm text-[var(--dim)]">
            Administrador: acesso total · Gerente: operação e financeiro · Vendedor: vendas, clientes, fiado e parcelas.
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={() => { setEditing(null); setShowForm(true); }}>
          <Plus size={18} /> Novo funcionário
        </button>
      </div>
      <section className="panel overflow-hidden">
        <ul className="divide-y divide-[rgba(28,39,64,.6)]">
          {(data.users ?? []).map((u) => (
            <li key={n(u.id)} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <p className="font-bold">{s(u.name)}</p>
                <p className="text-xs text-[var(--dim)]">{s(u.email)}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="chip border border-[rgba(10,132,255,.45)] bg-[rgba(10,132,255,.12)] text-[#7cc0ff]">
                  {roleLabels[s(u.role)] ?? s(u.role)}
                </span>
                <span className={`chip border ${n(u.active) === 1
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-red-500/40 bg-red-500/15 text-red-300"}`}>
                  {n(u.active) === 1 ? "Ativo" : "Inativo"}
                </span>
                <button type="button" className="btn-ghost !min-h-9 !px-2.5" aria-label={`Editar ${s(u.name)}`}
                  onClick={() => { setEditing(u); setShowForm(true); }}>
                  <Pencil size={15} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
      {showForm && <UserForm {...props} editing={editing} onClose={() => setShowForm(false)} />}
      <span className="hidden">{token ? "" : ""}</span>
    </div>
  );
}

function UserForm({ token, editing, onClose }: ViewProps & { editing: Row | null; onClose: () => void }) {
  const notify = useNotify();
  const [name, setName] = useState(editing ? s(editing.name) : "");
  const [email, setEmail] = useState(editing ? s(editing.email) : "");
  const [role, setRole] = useState<"admin" | "gerente" | "vendedor">(
    editing ? (s(editing.role) as "admin" | "gerente" | "vendedor") : "vendedor");
  const [active, setActive] = useState(editing ? n(editing.active) === 1 : true);
  const [password, setPassword] = useState("");
  const save = useAction(
    () => api.saveUser({
      token, id: editing ? n(editing.id) : null, name, email, role, active,
      password: password || undefined,
    }),
    editing ? "Funcionário atualizado." : "Funcionário criado. Ele trocará a senha no primeiro acesso.",
    () => onClose(),
  );
  return (
    <Modal title={editing ? "Editar funcionário" : "Novo funcionário"} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        if (name.trim().length < 2) { notify("Informe o nome do funcionário.", "error"); return; }
        if (!editing && password.length < 6) { notify("Defina uma senha inicial com pelo menos 6 caracteres.", "error"); return; }
        save.mutate(undefined as never);
      }}>
        <Field label="Nome *"><input className="input" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nome" /></Field>
        <Field label="E-mail de acesso *"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="E-mail de acesso" /></Field>
        <Field label="Perfil de acesso">
          <select className="input" aria-label="Perfil de acesso" value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
            <option value="vendedor">Vendedor — vendas, clientes, fiado e parcelas</option>
            <option value="gerente">Gerente — operação completa e financeiro</option>
            <option value="admin">Administrador — acesso total</option>
          </select>
        </Field>
        <Field label={editing ? "Nova senha (deixe vazio para manter)" : "Senha inicial *"}>
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} aria-label="Senha" autoComplete="new-password" />
        </Field>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-5 w-5 accent-[#0a84ff]" />
          Usuário ativo (pode entrar no sistema)
        </label>
        <FormActions onCancel={onClose} submitLabel={editing ? "Salvar alterações" : "Criar funcionário"} busy={save.isPending} />
      </form>
    </Modal>
  );
}

// ---------------- Termo de uso ----------------
export function TermsText() {
  const sections: [string, string[]][] = [
    ["Identificação do sistema", [
      "Nome: SD STORED. Tipo: Sistema de Gestão Comercial e Administrativa.",
      "Finalidade: controle de vendas, estoque, clientes, financeiro, despesas, parcelamentos e relatórios.",
    ]],
    ["1. Objetivo do sistema", [
      "O sistema SD STORED foi desenvolvido para auxiliar na administração da loja, centralizando informações e facilitando o gerenciamento das operações comerciais: controle de vendas e faturamento; cadastro e gerenciamento de produtos; controle de estoque, tamanhos e cores; cadastro e histórico de clientes; controle de compras pendentes e pagamentos; registro de despesas; controle de parcelamentos; relatórios financeiros e comerciais; acompanhamento de metas e desempenho; e fechamento de caixa.",
    ]],
    ["2. Acesso e responsabilidade", [
      "O acesso ao sistema é restrito a pessoas autorizadas pelo proprietário da SD STORED. O usuário responsável deverá manter suas credenciais em sigilo, não compartilhar sua senha com terceiros não autorizados, utilizar o sistema exclusivamente para atividades relacionadas à loja, comunicar imediatamente qualquer suspeita de acesso indevido e não tentar explorar falhas ou comprometer a segurança do sistema.",
      "O proprietário é responsável por autorizar os usuários que poderão acessar as informações comerciais da empresa.",
    ]],
    ["3. Segurança e proteção das informações", [
      "O sistema conta com mecanismos de proteção conforme os recursos efetivamente implementados, incluindo autenticação de usuários, controle de permissões, proteção das informações armazenadas, registro de atividades importantes, medidas de prevenção contra acessos não autorizados e rotinas de backup, quando disponibilizadas.",
      "Nenhum sistema conectado à internet está totalmente livre de riscos. Portanto, não existe garantia absoluta contra ataques, falhas técnicas ou incidentes de segurança.",
    ]],
    ["4. Armazenamento e preservação dos dados", [
      "As informações cadastradas deverão permanecer armazenadas no banco de dados enquanto o serviço estiver ativo e a infraestrutura necessária estiver mantida. O armazenamento depende da disponibilidade dos serviços utilizados; backups são necessários para recuperação de informações; falhas técnicas, exclusões indevidas ou incidentes podem ocasionar perda de dados; e nenhuma promessa de armazenamento eterno ou recuperação integral poderá ser considerada garantia absoluta.",
    ]],
    ["5. Responsabilidade sobre as informações", [
      "O proprietário da SD STORED é responsável pela veracidade das informações inseridas no sistema, incluindo nome e dados dos clientes, CPF e telefone, produtos e valores cadastrados, vendas realizadas, dívidas e pagamentos registrados e despesas e movimentações financeiras.",
      "O sistema funciona como ferramenta de gerenciamento e não substitui a conferência financeira e administrativa da empresa.",
    ]],
    ["6. Proteção de dados e LGPD", [
      "As informações pessoais cadastradas deverão ser utilizadas exclusivamente para finalidades legítimas relacionadas às atividades da loja, respeitando a Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018). O proprietário deverá observar suas obrigações quanto à coleta, utilização, armazenamento, compartilhamento e exclusão de dados pessoais, limitando o acesso às pessoas autorizadas e às finalidades necessárias.",
    ]],
    ["7. Registro de pagamentos e compras pendentes", [
      "O sistema permite registrar compras realizadas para pagamento posterior. O proprietário deverá conferir os valores e confirmar os pagamentos recebidos; a alteração de uma compra para o status de paga deverá ser realizada somente após a confirmação do recebimento; e o histórico de pagamentos deverá ser preservado conforme as funcionalidades disponíveis.",
    ]],
    ["8. Manutenção e disponibilidade", [
      "O sistema poderá passar por atualizações, correções e manutenções técnicas. Durante determinados procedimentos, algumas funcionalidades poderão ficar temporariamente indisponíveis. As atualizações poderão incluir melhorias de desempenho, segurança, usabilidade e novas funcionalidades.",
    ]],
    ["9. Limitações de responsabilidade", [
      "O sistema é uma ferramenta de apoio à gestão comercial e não substitui a responsabilidade do proprietário pela administração da loja, conferência de caixa, controle financeiro e validação das operações. Problemas decorrentes de credenciais compartilhadas, informações incorretas, configurações inadequadas ou serviços externos deverão ser analisados conforme suas respectivas causas e responsabilidades. Nenhuma disposição deste termo elimina responsabilidades legais aplicáveis às partes.",
    ]],
    ["10. Aceitação do termo", [
      "Ao utilizar o sistema SD STORED, o proprietário declara que leu e compreendeu as condições deste documento, está ciente das responsabilidades relacionadas ao acesso, compromete-se a proteger suas credenciais, está ciente das condições de armazenamento e segurança e compromete-se a utilizar o sistema de maneira adequada.",
      "Este documento deverá ser revisado juridicamente antes de ser utilizado como instrumento contratual definitivo.",
    ]],
  ];
  return (
    <div className="space-y-5 text-sm leading-relaxed text-[#c4cede]">
      <div>
        <h2 className="font-display text-xl font-extrabold text-white">TERMO DE USO E RESPONSABILIDADE</h2>
        <p className="mt-1 font-semibold text-[var(--accent2)]">SISTEMA DE GESTÃO SD STORED</p>
      </div>
      {sections.map(([title, paragraphs]) => (
        <section key={title}>
          <h3 className="font-display mb-1.5 font-bold text-white">{title}</h3>
          {paragraphs.map((p, i) => <p key={i} className="mb-2">{p}</p>)}
        </section>
      ))}
      <p className="border-t border-[var(--border)] pt-4 text-center font-semibold text-white">
        SD STORED — SISTEMA DE GESTÃO COMERCIAL<br />
        <span className="text-[var(--accent2)]">Tecnologia, organização e controle para sua loja.</span>
      </p>
    </div>
  );
}

// ---------------- Configurações ----------------
export function Settings(props: ViewProps) {
  const { data, token, user } = props;
  const notify = useNotify();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [recoveryEmailRequested, setRecoveryEmailRequested] = useState<boolean | null>(null);
  const [showTerms, setShowTerms] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState<string | null>(null);
  const [confirmDelivery, setConfirmDelivery] = useState(false);

  const changePassword = useAction(
    () => api.changePassword({ token, currentPassword, newPassword }),
    "Senha alterada com sucesso.",
    () => { setCurrentPassword(""); setNewPassword(""); setConfirmPassword(""); },
  );
  const generateCode = useAction(
    () => api.generateRecoveryCode({ token }),
    undefined,
    (result) => { setRecoveryCode(result.code); setRecoveryEmailRequested(result.emailRequested); },
  );
  const exportBackup = useAction(
    () => api.exportBackup({ token }),
    "Backup exportado. Guarde o arquivo em local seguro.",
    (result) => { void saveFile(result.filename, result.json, "application/json"); },
  );
  const runBackup = useAction(() => api.runBackup({ token }), "Backup criado e armazenado no sistema.");
  const downloadStored = useAction(
    (id: number) => api.downloadBackup({ token, id }),
    undefined,
    (result) => window.open(result.url, "_blank"),
  );
  const restore = useAction(
    (json: string) => api.restoreBackup({ token, json }),
    "Backup restaurado. Confira os dados do sistema.",
    () => setConfirmRestore(null),
  );
  const prepareDelivery = useAction(
    () => api.resetTermsForDelivery({ token }),
    undefined,
    () => {
      localStorage.removeItem("sd-stored-session");
      sessionStorage.removeItem("sd-stored-session");
      window.location.reload();
    },
  );

  return (
    <div className="fade-up space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold">Configurações</h1>
        <p className="text-sm text-[var(--dim)]">{user.name} · {user.email} · perfil {user.role === "admin" ? "Administrador" : user.role === "gerente" ? "Gerente" : "Vendedor"}</p>
      </div>

      {user.mustChangePassword && (
        <section className="rounded-xl border border-amber-500/40 bg-amber-500/[.08] p-4">
          <p className="flex items-center gap-2 font-bold text-amber-300"><AlertTriangle size={18} /> Troque a senha inicial</p>
          <p className="mt-1 text-sm text-[#c4cede]">Por segurança, altere a senha inicial agora, no formulário abaixo.</p>
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="panel p-5">
          <h2 className="font-display mb-4 flex items-center gap-2 font-bold"><KeyRound size={18} className="text-[var(--accent2)]" /> Alterar senha</h2>
          <form className="space-y-3" onSubmit={(e) => {
            e.preventDefault();
            if (newPassword.length < 6) { notify("A nova senha deve ter pelo menos 6 caracteres.", "error"); return; }
            if (newPassword !== confirmPassword) { notify("A confirmação não confere com a nova senha.", "error"); return; }
            changePassword.mutate(undefined as never);
          }}>
            <Field label="Senha atual"><input className="input" type="password" value={currentPassword} aria-label="Senha atual" autoComplete="current-password" onChange={(e) => setCurrentPassword(e.target.value)} /></Field>
            <Field label="Nova senha"><input className="input" type="password" value={newPassword} aria-label="Nova senha" autoComplete="new-password" onChange={(e) => setNewPassword(e.target.value)} /></Field>
            <Field label="Confirmar nova senha"><input className="input" type="password" value={confirmPassword} aria-label="Confirmar nova senha" autoComplete="new-password" onChange={(e) => setConfirmPassword(e.target.value)} /></Field>
            <button type="submit" className="btn-primary w-full" disabled={changePassword.isPending}>Alterar senha</button>
          </form>
          <div className="mt-5 border-t border-[var(--border)] pt-4">
            <h3 className="font-display font-bold">Código de recuperação</h3>
            <p className="mt-1 text-sm text-[var(--dim)]">
              Gere um código para redefinir a senha na tela de login caso a esqueça. O código é
              destinado a <strong className="text-white">Henricksilva298@gmail.com</strong> e também
              aparece aqui uma única vez — anote e guarde em local seguro.
            </p>
            {recoveryCode ? (
              <>
                <p className="tnum mt-3 rounded-xl border border-[rgba(10,132,255,.45)] bg-[rgba(10,132,255,.08)] px-4 py-3 text-center text-lg font-extrabold tracking-widest">{recoveryCode}</p>
                <p className="mt-2 text-sm text-[var(--dim)]">
                  {recoveryEmailRequested
                    ? "Código enviado para Henricksilva298@gmail.com — confira a caixa de entrada (e o spam) em alguns instantes."
                    : "Envio automático por e-mail não configurado — anote o código acima ou use o botão abaixo para enviá-lo para Henricksilva298@gmail.com."}
                </p>
                <a className="btn-ghost mt-3 inline-flex"
                  href={`mailto:Henricksilva298@gmail.com?subject=${encodeURIComponent("SD STORED — código de recuperação de senha")}&body=${encodeURIComponent(`Meu código de recuperação de senha da SD STORED é: ${recoveryCode}\n\nUse na tela de login em "Esqueceu sua senha?", junto com o e-mail da conta. Não compartilhe este código.`)}`}>
                  <Mail size={16} /> Enviar código para meu e-mail
                </a>
              </>
            ) : (
              <button type="button" className="btn-ghost mt-3" disabled={generateCode.isPending}
                onClick={() => generateCode.mutate(undefined as never)}>
                <ShieldCheck size={16} /> Gerar código de recuperação
              </button>
            )}
          </div>
        </section>

        {user.role === "admin" && (
          <section className="panel p-5">
            <h2 className="font-display mb-1 font-bold">Backup e recuperação</h2>
            <p className="mb-4 text-sm text-[var(--dim)]">
              Backup automático diário armazenado no sistema, além da exportação manual. O arquivo contém os dados da loja — guarde em local seguro.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-primary" disabled={runBackup.isPending} onClick={() => runBackup.mutate(undefined as never)}>
                Criar backup agora
              </button>
              <button type="button" className="btn-ghost" disabled={exportBackup.isPending} onClick={() => exportBackup.mutate(undefined as never)}>
                <Download size={16} /> Exportar arquivo
              </button>
              <label className="btn-ghost cursor-pointer">
                <Upload size={16} /> Restaurar de arquivo
                <input type="file" accept="application/json,.json" className="hidden" aria-label="Arquivo de backup para restaurar"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setConfirmRestore(await file.text());
                  }} />
              </label>
            </div>
            {(data.backups ?? []).length > 0 ? (
              <ul className="mt-4 divide-y divide-[rgba(28,39,64,.6)] text-sm">
                {(data.backups ?? []).slice(0, 10).map((b) => (
                  <li key={n(b.id)} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span>
                      {fmtDateTime(n(b.created_at))} · {s(b.kind) === "automatico" ? "Automático" : s(b.kind) === "pre-restauracao" ? "Antes de restauração" : "Manual"}
                      {s(b.created_by) ? ` · ${s(b.created_by)}` : ""} · {(n(b.size_bytes) / 1024).toFixed(1)} KB
                    </span>
                    <button type="button" className="btn-ghost !min-h-8 text-sm" onClick={() => downloadStored.mutate(n(b.id))}>
                      <Download size={14} /> Baixar
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-[var(--dim)]">Nenhum backup criado ainda. Crie o primeiro agora.</p>
            )}
          </section>
        )}
      </div>

      <section className="panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold">Termos de uso e privacidade</h2>
            <p className="text-sm text-[var(--dim)]">
              {(data.termsAcceptances ?? []).length > 0
                ? `Aceito por você uma única vez, em ${fmtDateTime(n((data.termsAcceptances ?? [])[0]?.accepted_at))} (versão ${s((data.termsAcceptances ?? [])[0]?.version)}, registro #${n((data.termsAcceptances ?? [])[0]?.id)}). O aceite fica salvo aqui nas configurações e o termo não aparece mais na entrada do sistema.`
                : "Aceite ainda não registrado."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-ghost" onClick={() => setShowTerms(true)}>Ler o termo</button>
            {user.role === "admin" && (data.termsAcceptances ?? []).length > 0 && (
              <button type="button" className="btn-ghost" onClick={() => setConfirmDelivery(true)}>
                Preparar entrega ao cliente
              </button>
            )}
          </div>
        </div>
        {user.role === "admin" && (
          <p className="mt-3 text-sm text-[var(--dim)]">
            Vai entregar o sistema e o termo já foi aceito em teste nesta conta? Use
            “Preparar entrega ao cliente”: o aceite atual é apagado, a sessão é encerrada e,
            no próximo login, o cliente vê o termo uma única vez. Depois que ele aceitar,
            o termo não aparece mais e o aceite fica salvo aqui.
          </p>
        )}
      </section>

      {user.role === "admin" && (data.audit ?? []).length > 0 && (
        <section className="panel p-5">
          <h2 className="font-display mb-3 font-bold">Auditoria — atividades recentes</h2>
          <ul className="divide-y divide-[rgba(28,39,64,.6)] text-sm">
            {(data.audit ?? []).slice(0, 30).map((a) => (
              <li key={n(a.id)} className="flex flex-wrap justify-between gap-2 py-2.5">
                <span><strong>{s(a.user_name) || "Sistema"}</strong> · {s(a.action).replace(/_/g, " ")}{s(a.details) ? ` · ${s(a.details)}` : ""}</span>
                <span className="text-[var(--dim)]">{fmtDateTime(n(a.created_at))}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {showTerms && (
        <Modal title="Termo de Uso e Responsabilidade" onClose={() => setShowTerms(false)} wide>
          <TermsText />
        </Modal>
      )}
      {confirmDelivery && (
        <Confirm title="Preparar entrega ao cliente" confirmLabel="Preparar entrega e sair"
          text="O aceite do termo registrado nesta conta será apagado e você será desconectado agora. No próximo login — o primeiro acesso do cliente — o termo de uso, privacidade e segurança aparece uma única vez para ele ler e aceitar. Depois do aceite, ele nunca mais aparece na entrada e fica salvo nas Configurações. Deseja continuar?"
          onClose={() => setConfirmDelivery(false)}
          onConfirm={() => prepareDelivery.mutate(undefined as never)} />
      )}
      {confirmRestore !== null && (
        <Confirm title="Restaurar backup" danger confirmLabel="Restaurar e substituir os dados"
          text="A restauração substitui todos os dados atuais pelos dados do arquivo. Um backup de segurança do estado atual será criado antes. Deseja continuar?"
          onClose={() => setConfirmRestore(null)}
          onConfirm={() => restore.mutate(confirmRestore)} />
      )}
      <span className="hidden">{firstName(user.name)}</span>
    </div>
  );
}
