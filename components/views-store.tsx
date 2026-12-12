import { useMemo, useRef, useState, type ChangeEvent } from "react";
import {
Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import {
Archive, ArrowDownCircle, ArrowUpCircle, Camera, MessageCircle, Package,
Paperclip, Pencil, Plus, Target, Trash2, Trophy, Wallet,
} from "lucide-react";
import { api } from "./api";
import { useAction, stockTotal, variantsOf, type ViewProps } from "./common";
import { Confirm, Empty, Field, FormActions, Kpi, Modal, MoneyInput, NumberInput, SearchInput, StatusChip, Tabs, useNotify } from "./components";
import {
addDays, brl, dateStrOf, EXPENSE_CATEGORIES, fileToBase64, financeStats, firstName,
fmtDate, fmtDateTime, isOverdue, monthEnd, monthStart, n, PAYMENT_LABELS,
periodRange, photoFromGallery, s, SIZES, todayStr, whatsLink, type Row,
} from "./lib";
import { goalProgress } from "./views-sales";


const chartTooltip = {
  contentStyle: { background: "#0b0f1a", border: "1px solid #1c2740", borderRadius: 10, color: "#f5f8ff" },
  formatter: (value: unknown) => [brl(Number(value) || 0), ""],
};

// ---------------- Clientes ----------------
export function Customers(props: ViewProps) {
  const { data, token, user } = props;
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [detail, setDetail] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const remove = useAction(
    (id: number) => api.deleteCustomer({ token, id }),
    "Cliente excluído.",
    () => setDeleting(null),
  );
  const customers = (data.customers ?? []).filter((c) =>
    !search || `${s(c.name)} ${s(c.cpf)} ${s(c.phone)} ${s(c.whatsapp)}`.toLowerCase().includes(search.toLowerCase()));
  const pendingOf = (c: Row) =>
    (data.debts ?? []).filter((d) => n(d.customer_id) === n(c.id) && ["pendente", "parcial"].includes(s(d.status)))
      .reduce((sum, d) => sum + (n(d.total_cents) - n(d.paid_cents)), 0) +
    (data.installments ?? []).filter((i) => n(i.customer_id) === n(c.id))
      .reduce((sum, i) => sum + Math.max(0, n(i.amount_cents) - n(i.paid_cents)), 0);

  return (
    <div className="fade-up space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">Clientes</h1>
          <p className="text-sm text-[var(--dim)]">{(data.customers ?? []).length} cliente(s) cadastrado(s).</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => { setEditing(null); setShowForm(true); }}>
          <Plus size={18} /> Novo cliente
        </button>
      </div>
      <SearchInput value={search} onChange={setSearch} placeholder="Buscar por nome, CPF ou telefone…" />
      <section className="panel overflow-hidden">
        {customers.length === 0 ? (
          <Empty title="Nenhum cliente cadastrado" text="Cadastre os clientes da loja para acompanhar compras, fiado e parcelas."
            action={<button type="button" className="btn-primary mt-2" onClick={() => setShowForm(true)}><Plus size={17} /> Novo cliente</button>} />
        ) : (
          <ul className="divide-y divide-[rgba(28,39,64,.6)]">
            {customers.map((c) => {
              const pending = pendingOf(c);
              const phone = s(c.whatsapp) || s(c.phone);
              return (
                <li key={n(c.id)} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <button type="button" className="min-w-0 text-left" onClick={() => setDetail(c)}>
                    <span className="block truncate font-bold">{s(c.name)}</span>
                    <span className="block text-xs text-[var(--dim)]">
                      {[s(c.neighborhood), phone, s(c.cpf) ? `CPF ${s(c.cpf)}` : ""].filter(Boolean).join(" · ") || "Sem contato informado"}
                    </span>
                  </button>
                  <div className="flex items-center gap-2">
                    {pending > 0
                      ? <span className="chip border border-amber-500/40 bg-amber-500/15 text-amber-300">Deve {brl(pending)}</span>
                      : <span className="chip border border-emerald-500/40 bg-emerald-500/15 text-emerald-300">Em dia</span>}
                    {phone && (
                      <a className="btn-whats !min-h-9 !px-2.5" aria-label={`WhatsApp de ${s(c.name)}`} target="_blank" rel="noreferrer"
                        href={whatsLink(phone, `Olá, ${firstName(s(c.name))}! Aqui é da SD STORED. Como posso ajudar?`)}>
                        <MessageCircle size={16} />
                      </a>
                    )}
                    <button type="button" className="btn-ghost !min-h-9 !px-2.5" aria-label={`Editar ${s(c.name)}`}
                      onClick={() => { setEditing(c); setShowForm(true); }}>
                      <Pencil size={15} />
                    </button>
                    {user.role !== "vendedor" && (
                      <button type="button" className="btn-ghost !min-h-9 !px-2.5 text-red-300" aria-label={`Excluir ${s(c.name)}`}
                        onClick={() => setDeleting(c)}>
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {showForm && <CustomerForm {...props} editing={editing} onClose={() => setShowForm(false)} />}
      {detail && <CustomerDetail {...props} customer={detail} onClose={() => setDetail(null)} />}
      {deleting && (
        <Confirm title="Excluir cliente" danger confirmLabel="Excluir"
          text={`Excluir ${s(deleting.name)}? Clientes com histórico de compras não podem ser excluídos.`}
          onClose={() => setDeleting(null)} onConfirm={() => remove.mutate(n(deleting.id))} />
      )}
    </div>
  );
}

function CustomerForm({ token, editing, onClose }: ViewProps & { editing: Row | null; onClose: () => void }) {
  const notify = useNotify();
  const [form, setForm] = useState({
    name: editing ? s(editing.name) : "", cpf: editing ? s(editing.cpf) : "",
    neighborhood: editing ? s(editing.neighborhood) : "", street: editing ? s(editing.street) : "",
    houseNumber: editing ? s(editing.house_number) : "", phone: editing ? s(editing.phone) : "",
    whatsapp: editing ? s(editing.whatsapp) : "", notes: editing ? s(editing.notes) : "",
  });
  const save = useAction(
    () => api.saveCustomer({ token, id: editing ? n(editing.id) : null, ...form }),
    editing ? "Cliente atualizado." : "Cliente cadastrado.",
    () => onClose(),
  );
  const set = (key: keyof typeof form) => (e: ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));
  return (
    <Modal title={editing ? "Editar cliente" : "Novo cliente"} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        if (form.name.trim().length < 2) { notify("Informe o nome completo do cliente.", "error"); return; }
        save.mutate(undefined as never);
      }}>
        <Field label="Nome completo *">
          <input className="input" value={form.name} onChange={set("name")} aria-label="Nome completo" />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="CPF"><input className="input" value={form.cpf} onChange={set("cpf")} aria-label="CPF" placeholder="000.000.000-00" inputMode="numeric" /></Field>
          <Field label="Telefone"><input className="input" value={form.phone} onChange={set("phone")} aria-label="Telefone" placeholder="(86) 99999-9999" inputMode="tel" /></Field>
          <Field label="WhatsApp"><input className="input" value={form.whatsapp} onChange={set("whatsapp")} aria-label="WhatsApp" placeholder="(86) 99999-9999" inputMode="tel" /></Field>
          <Field label="Bairro"><input className="input" value={form.neighborhood} onChange={set("neighborhood")} aria-label="Bairro" /></Field>
          <Field label="Rua"><input className="input" value={form.street} onChange={set("street")} aria-label="Rua" /></Field>
          <Field label="Número da residência"><input className="input" value={form.houseNumber} onChange={set("houseNumber")} aria-label="Número da residência" /></Field>
        </div>
        <Field label="Observações"><input className="input" value={form.notes} onChange={set("notes")} aria-label="Observações" /></Field>
        <FormActions onCancel={onClose} submitLabel={editing ? "Salvar alterações" : "Cadastrar cliente"} busy={save.isPending} />
      </form>
    </Modal>
  );
}

function CustomerDetail({ data, customer, onClose }: ViewProps & { customer: Row; onClose: () => void }) {
  const sales = (data.sales ?? []).filter((v) => n(v.customer_id) === n(customer.id));
  const debts = (data.debts ?? []).filter((d) => n(d.customer_id) === n(customer.id));
  const installments = (data.installments ?? []).filter((i) => n(i.customer_id) === n(customer.id));
  const payments = (data.payments ?? []).filter((p) => n(p.customer_id) === n(customer.id) && n(p.reversed) === 0);
  const spent = sales.filter((v) => s(v.status) !== "cancelada").reduce((sum, v) => sum + n(v.total_cents), 0)
    + debts.filter((d) => !d.sale_id).reduce((sum, d) => sum + n(d.total_cents), 0);
  const pending = debts.filter((d) => ["pendente", "parcial"].includes(s(d.status)))
      .reduce((sum, d) => sum + (n(d.total_cents) - n(d.paid_cents)), 0)
    + installments.reduce((sum, i) => sum + Math.max(0, n(i.amount_cents) - n(i.paid_cents)), 0);
  const paidTotal = payments.reduce((sum, p) => sum + n(p.amount_cents), 0);
  const phone = s(customer.whatsapp) || s(customer.phone);
  return (
    <Modal title={s(customer.name)} onClose={onClose} wide>
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="Total em compras" value={brl(spent)} />
          <Kpi label="Total pago" value={brl(paidTotal)} tone="green" />
          <Kpi label="Pendente" value={brl(pending)} tone={pending > 0 ? "amber" : "green"} />
          <Kpi label="Situação" value={pending > 0 ? "Com pendência" : "Em dia"} />
        </div>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div><dt className="text-[var(--dim)]">CPF</dt><dd className="font-semibold">{s(customer.cpf) || "—"}</dd></div>
          <div><dt className="text-[var(--dim)]">WhatsApp</dt><dd className="font-semibold">{phone || "—"}</dd></div>
          <div><dt className="text-[var(--dim)]">Endereço</dt>
            <dd className="font-semibold">{[s(customer.street), s(customer.house_number), s(customer.neighborhood)].filter(Boolean).join(", ") || "—"}</dd></div>
          <div><dt className="text-[var(--dim)]">Cliente desde</dt><dd className="font-semibold">{fmtDate(dateStrOf(n(customer.created_at)))}</dd></div>
        </dl>
        {phone && (
          <a className="btn-whats" target="_blank" rel="noreferrer"
            href={whatsLink(phone, `Olá, ${firstName(s(customer.name))}! Aqui é da SD STORED. Como posso ajudar?`)}>
            <MessageCircle size={16} /> Conversar no WhatsApp
          </a>
        )}
        <section>
          <h3 className="font-display mb-2 font-bold">Histórico de compras</h3>
          {sales.length === 0 && debts.length === 0
            ? <p className="text-sm text-[var(--dim)]">Nenhuma compra registrada para este cliente.</p>
            : (
              <ul className="divide-y divide-[rgba(28,39,64,.6)] text-sm">
                {sales.map((v) => (
                  <li key={`s${n(v.id)}`} className="flex justify-between gap-3 py-2.5">
                    <span>Venda #{n(v.id)} · {fmtDate(dateStrOf(n(v.sold_at)))} · {PAYMENT_LABELS[s(v.payment_method)] ?? s(v.payment_method)}</span>
                    <span className="flex items-center gap-2"><strong className="tnum">{brl(n(v.total_cents))}</strong><StatusChip status={s(v.status)} /></span>
                  </li>
                ))}
                {debts.map((d) => (
                  <li key={`d${n(d.id)}`} className="flex justify-between gap-3 py-2.5">
                    <span>Fiado · {s(d.items_text)} · vence {fmtDate(s(d.due_date))}</span>
                    <span className="flex items-center gap-2"><strong className="tnum">{brl(n(d.total_cents))}</strong><StatusChip status={s(d.status)} /></span>
                  </li>
                ))}
              </ul>
            )}
        </section>
        {installments.length > 0 && (
          <section>
            <h3 className="font-display mb-2 font-bold">Parcelas</h3>
            <ul className="divide-y divide-[rgba(28,39,64,.6)] text-sm">
              {installments.map((i) => (
                <li key={n(i.id)} className="flex justify-between gap-3 py-2.5">
                  <span>Parcela {n(i.number)}/{n(i.total_count)} · vence {fmtDate(s(i.due_date))}</span>
                  <strong className="tnum">{brl(n(i.amount_cents))}{n(i.paid_cents) > 0 ? ` (pago ${brl(n(i.paid_cents))})` : ""}</strong>
                </li>
              ))}
            </ul>
          </section>
        )}
        {payments.length > 0 && (
          <section>
            <h3 className="font-display mb-2 font-bold">Pagamentos realizados</h3>
            <ul className="divide-y divide-[rgba(28,39,64,.6)] text-sm">
              {payments.map((p) => (
                <li key={n(p.id)} className="flex justify-between gap-3 py-2.5">
                  <span>{fmtDateTime(n(p.paid_at))} · {PAYMENT_LABELS[s(p.method)] ?? s(p.method)}{s(p.note) ? ` · ${s(p.note)}` : ""}</span>
                  <strong className="tnum text-emerald-300">{brl(n(p.amount_cents))}</strong>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Modal>
  );
}

// ---------------- Estoque ----------------
/** "Preta, Branca" -> ["Preta", "Branca"] (cores/tamanhos disponíveis). */
export const parseList = (value: unknown): string[] =>
  [...new Set(s(value).split(",").map((item) => item.trim()).filter(Boolean))];
export const productColors = (data: ViewProps["data"], productId: unknown): string[] =>
  [...new Set(variantsOf(data, productId).flatMap((v) => parseList(v.color)))];
export const productSizes = (data: ViewProps["data"], productId: unknown): string[] =>
  [...new Set(variantsOf(data, productId).flatMap((v) => parseList(v.size)))];

export function Stock(props: ViewProps) {
  const { data, fileUrls, token, user } = props;
  const notify = useNotify();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [size, setSize] = useState("");
  const [color, setColor] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [moving, setMoving] = useState<Row | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [removingPhoto, setRemovingPhoto] = useState<Row | null>(null);
  const [removingProduct, setRemovingProduct] = useState<Row | null>(null);
  const [savingPhotoId, setSavingPhotoId] = useState<number | null>(null);
  const photoTarget = useRef<Row | null>(null);
  const photoInput = useRef<HTMLInputElement | null>(null);
  const archive = useAction(
    (args: { id: number; archived: boolean }) => api.archiveProduct({ token, ...args }),
    "Produto atualizado.",
  );
  const removeProduct = useAction(
    (id: number) => api.deleteProduct({ token, id }),
    "Produto removido do estoque.",
    () => setRemovingProduct(null),
  );
  const setPhoto = useAction(
    (args: { id: number; photoBase64?: string; photoMime?: string; removePhoto?: boolean }) =>
      api.setProductPhoto({ token, ...args }),
    undefined,
    () => { setRemovingPhoto(null); setSavingPhotoId(null); },
  );

  async function pickGalleryPhoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const product = photoTarget.current;
    e.target.value = "";
    if (!file || !product) return;
    setSavingPhotoId(n(product.id));
    try {
      const prepared = await photoFromGallery(file);
      setPhoto.mutate(
        { id: n(product.id), photoBase64: prepared.base64, photoMime: prepared.mime },
        {
          onSuccess: () => notify(`Foto de "${s(product.name)}" salva no estoque.`),
          onError: () => setSavingPhotoId(null),
        },
      );
    } catch (error) {
      setSavingPhotoId(null);
      notify(error instanceof Error ? error.message : "Não foi possível salvar essa foto.", "error");
    }
  }
  const categories = [...new Set((data.products ?? []).map((p) => s(p.category)).filter(Boolean))];
  const colors = [...new Set((data.variants ?? []).flatMap((v) => parseList(v.color)))];
  const products = (data.products ?? [])
    .filter((p) => showArchived || n(p.archived) === 0)
    .filter((p) => !category || s(p.category) === category)
    .filter((p) => !search || `${s(p.name)} ${s(p.category)} ${s(p.description)}`.toLowerCase().includes(search.toLowerCase()))
    .filter((p) => !size || productSizes(data, p.id).includes(size))
    .filter((p) => !color || productColors(data, p.id).includes(color));
  const canEdit = user.role !== "vendedor";

  return (
    <div className="fade-up space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">Estoque</h1>
          <p className="text-sm text-[var(--dim)]">
            {(data.products ?? []).filter((p) => n(p.archived) === 0).length} produto(s) ·{" "}
            {(data.variants ?? []).reduce((sum, v) => sum + n(v.quantity), 0)} peça(s) em estoque
          </p>
        </div>
        {canEdit && (
          <button type="button" className="btn-primary" onClick={() => { setEditing(null); setShowForm(true); }}>
            <Plus size={18} /> Novo produto
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <SearchInput value={search} onChange={setSearch} placeholder="Buscar por nome ou categoria…" />
        <select className="input !w-auto" aria-label="Filtrar por categoria" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">Todas as categorias</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select className="input !w-auto" aria-label="Filtrar por tamanho" value={size} onChange={(e) => setSize(e.target.value)}>
          <option value="">Todos os tamanhos</option>
          {SIZES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select className="input !w-auto" aria-label="Filtrar por cor" value={color} onChange={(e) => setColor(e.target.value)}>
          <option value="">Todas as cores</option>
          {colors.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} className="h-5 w-5 accent-[#0a84ff]" />
          Mostrar arquivados
        </label>
      </div>

      {products.length === 0 ? (
        <section className="panel">
          <Empty title="Nenhum produto no estoque"
            text="Cadastre as peças da loja com nome, categoria, cores, foto, quantidade e tamanhos para controlar o estoque."
            action={canEdit ? <button type="button" className="btn-primary mt-2" onClick={() => setShowForm(true)}><Plus size={17} /> Novo produto</button> : undefined} />
        </section>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {products.map((p) => {
            const total = stockTotal(data, p.id);
            const photo = p.photo_key ? fileUrls[s(p.photo_key)] : undefined;
            const low = total <= n(p.low_stock_threshold);
            const availableColors = productColors(data, p.id);
            const availableSizes = productSizes(data, p.id);
            return (
              <article key={n(p.id)} className="panel overflow-hidden">
                {photo
                  ? <img src={photo} alt={s(p.name)} className="h-44 w-full object-cover" />
                  : <div className="flex h-44 items-center justify-center bg-white/[.03] text-[var(--dim)]"><Package size={44} /></div>}
                <div className="p-4">
                  <h2 className="truncate font-bold">{s(p.name)}</h2>
                  <p className="text-xs text-[var(--dim)]">
                    {s(p.category) || "Sem categoria"}{n(p.archived) === 1 ? " · Arquivado" : ""}
                  </p>
                  {s(p.description) && <p className="mt-1.5 line-clamp-2 text-sm text-[#c4cede]">{s(p.description)}</p>}
                  <dl className="mt-3 space-y-1 text-sm">
                    <div className="flex gap-2">
                      <dt className="shrink-0 text-[var(--dim)]">Cores:</dt>
                      <dd className="font-semibold">{availableColors.length ? availableColors.join(", ") : "—"}</dd>
                    </div>
                    <div className="flex gap-2">
                      <dt className="shrink-0 text-[var(--dim)]">Tamanhos:</dt>
                      <dd className="font-semibold">{availableSizes.length ? availableSizes.join(", ") : "—"}</dd>
                    </div>
                  </dl>
                  <p className={`mt-3 text-sm font-bold ${low ? "text-amber-300" : "text-emerald-300"}`}>
                    {total} peça(s) em estoque{low ? " — estoque baixo" : ""}
                  </p>
                  {canEdit && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" className="btn-ghost !min-h-9 text-sm"
                        disabled={savingPhotoId === n(p.id)}
                        aria-label={`${photo ? "Trocar" : "Adicionar"} foto de ${s(p.name)} da galeria`}
                        onClick={() => { photoTarget.current = p; photoInput.current?.click(); }}>
                        <Camera size={14} /> {savingPhotoId === n(p.id) ? "Salvando foto…" : photo ? "Trocar foto da galeria" : "Foto da galeria"}
                      </button>
                      {photo && (
                        <button type="button" className="btn-ghost !min-h-9 text-sm text-red-300"
                          aria-label={`Remover foto de ${s(p.name)}`}
                          onClick={() => setRemovingPhoto(p)}>
                          <Trash2 size={14} /> Remover foto
                        </button>
                      )}
                      <button type="button" className="btn-ghost !min-h-9 text-sm" onClick={() => { setEditing(p); setShowForm(true); }}>
                        <Pencil size={14} /> Editar
                      </button>
                      <button type="button" className="btn-ghost !min-h-9 text-sm" onClick={() => setMoving(p)}>
                        Entrada / saída
                      </button>
                      <button type="button" className="btn-ghost !min-h-9 text-sm"
                        onClick={() => archive.mutate({ id: n(p.id), archived: n(p.archived) === 0 })}>
                        <Archive size={14} /> {n(p.archived) === 1 ? "Reativar" : "Arquivar"}
                      </button>
                      <button type="button" className="btn-danger !min-h-9 text-sm"
                        aria-label={`Remover ${s(p.name)} do estoque`}
                        onClick={() => setRemovingProduct(p)}>
                        <Trash2 size={14} /> Remover produto
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {(data.stockMovements ?? []).length > 0 && (
        <section className="panel p-5">
          <h2 className="font-display mb-3 font-bold">Histórico de movimentações</h2>
          <ul className="divide-y divide-[rgba(28,39,64,.6)] text-sm">
            {(data.stockMovements ?? []).slice(0, 15).map((m) => {
              const product = (data.products ?? []).find((p) => n(p.id) === n(m.product_id));
              return (
                <li key={n(m.id)} className="flex flex-wrap justify-between gap-2 py-2.5">
                  <span>
                    {n(m.quantity) > 0
                      ? <ArrowUpCircle className="mr-1 inline text-emerald-400" size={15} />
                      : <ArrowDownCircle className="mr-1 inline text-red-400" size={15} />}
                    <strong>{product ? s(product.name) : "Produto"}</strong> · {s(m.reason) || s(m.kind)}
                    {s(m.user_name) ? ` · ${s(m.user_name)}` : ""}
                  </span>
                  <span className="text-[var(--dim)]">
                    <strong className={`tnum ${n(m.quantity) > 0 ? "text-emerald-300" : "text-red-300"}`}>
                      {n(m.quantity) > 0 ? "+" : ""}{n(m.quantity)}
                    </strong>{" "}· {fmtDateTime(n(m.created_at))}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <input ref={photoInput} type="file" accept="image/*" className="hidden"
        aria-label="Escolher foto do produto na galeria" onChange={pickGalleryPhoto} />
      {removingPhoto && (
        <Confirm title="Remover foto do produto" danger confirmLabel="Remover foto"
          text={`Remover a foto de "${s(removingPhoto.name)}"? O produto continua no estoque, só a foto é apagada.`}
          onClose={() => setRemovingPhoto(null)}
          onConfirm={() => setPhoto.mutate(
            { id: n(removingPhoto.id), removePhoto: true },
            { onSuccess: () => notify("Foto removida do produto.") },
          )} />
      )}
      {removingProduct && (
        <Confirm title="Remover produto do estoque" danger confirmLabel="Remover produto"
          text={`Remover "${s(removingProduct.name)}" e todas as informações dele do estoque (foto, cores, tamanhos, quantidade e movimentações)? Essa ação não tem volta. O histórico de vendas já feitas continua registrado.`}
          onClose={() => setRemovingProduct(null)}
          onConfirm={() => removeProduct.mutate(n(removingProduct.id))} />
      )}
      {showForm && <ProductForm {...props} editing={editing} onClose={() => setShowForm(false)} />}
      {moving && <StockMoveForm {...props} product={moving} onClose={() => setMoving(null)} />}
    </div>
  );
}

function ProductForm({ data, fileUrls, token, editing, onClose }: ViewProps & { editing: Row | null; onClose: () => void }) {
  const notify = useNotify();
  // Cadastro simples, só com as informações pedidas: nome, categoria,
  // cores disponíveis, imagem, quantas peças, descrição (opcional) e
  // tamanhos disponíveis.
  const [name, setName] = useState(editing ? s(editing.name) : "");
  const [category, setCategory] = useState(editing ? s(editing.category) : "");
  const [colorsText, setColorsText] = useState(
    editing ? productColors(data, editing.id).join(", ") : "");
  const [sizes, setSizes] = useState<string[]>(
    editing ? productSizes(data, editing.id) : []);
  const [quantity, setQuantity] = useState(editing ? stockTotal(data, editing.id) : 0);
  const [description, setDescription] = useState(editing ? s(editing.description) : "");
  const [photo, setPhoto] = useState<{ base64: string; mime: string } | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string>(
    editing?.photo_key ? (fileUrls[s(editing.photo_key)] ?? "") : "");
  const [removePhoto, setRemovePhoto] = useState(false);

  const categories = [...new Set((data.products ?? []).map((p) => s(p.category)).filter(Boolean))];
  const sizeOptions = [...new Set([...SIZES, ...sizes])];
  const firstVariant = editing ? variantsOf(data, editing.id)[0] : undefined;

  const save = useAction(
    () => api.saveProduct({
      token, id: editing ? n(editing.id) : null, name, description, category,
      // Campos antigos fora do cadastro simples: preserva o que já existia.
      code: editing ? s(editing.code) : "",
      priceCents: editing ? n(editing.price_cents) : 0,
      costCents: editing ? n(editing.cost_cents) : 0,
      lowStockThreshold: editing ? n(editing.low_stock_threshold) : 3,
      photoBase64: photo?.base64, photoMime: photo?.mime, removePhoto,
      variants: [{
        id: firstVariant ? n(firstVariant.id) : null,
        color: parseList(colorsText).join(", "),
        size: sizes.join(", "),
        quantity,
      }],
    }),
    editing ? "Produto atualizado." : "Produto cadastrado no estoque.",
    () => onClose(),
  );

  async function pickPhoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const prepared = await photoFromGallery(file);
      setPhoto({ base64: prepared.base64, mime: prepared.mime });
      setPhotoPreview(prepared.previewUrl);
      setRemovePhoto(false);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível ler essa foto.", "error");
    }
  }

  function toggleSize(size: string) {
    setSizes((prev) => (prev.includes(size) ? prev.filter((x) => x !== size) : [...prev, size]));
  }

  return (
    <Modal title={editing ? "Editar produto" : "Novo produto"} onClose={onClose} wide>
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        if (name.trim().length < 2) { notify("Informe o nome do produto (ex.: Camisa gola polo V).", "error"); return; }
        if (category.trim().length < 2) { notify("Informe a categoria do produto.", "error"); return; }
        if (parseList(colorsText).length === 0) { notify("Informe as cores disponíveis (ex.: Preta, Branca).", "error"); return; }
        if (sizes.length === 0) { notify("Marque os tamanhos disponíveis.", "error"); return; }
        save.mutate(undefined as never);
      }}>
        <Field label="Nome do produto *">
          <input className="input" value={name}
            onChange={(e) => setName(e.target.value)} aria-label="Nome do produto"
            placeholder="Ex.: Camisa gola polo V" />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Categoria *">
            <input className="input" value={category}
              onChange={(e) => setCategory(e.target.value)} aria-label="Categoria"
              placeholder="Ex.: Camisas" list="sd-product-categories" />
            <datalist id="sd-product-categories">
              {categories.map((c) => <option key={c} value={c} />)}
            </datalist>
          </Field>
          <Field label="Quantas peças em estoque">
            <NumberInput value={quantity} onChange={setQuantity} max={100000}
              ariaLabel="Quantas peças em estoque" placeholder="Ex.: 20" />
          </Field>
        </div>
        <Field label="Cores disponíveis *" hint="Separe por vírgula. Ex.: Preta, Branca, Azul">
          <input className="input" value={colorsText} onChange={(e) => setColorsText(e.target.value)}
            aria-label="Cores disponíveis" placeholder="Ex.: Preta, Branca, Azul" />
        </Field>
        <div>
          <p className="mb-1.5 text-sm font-semibold text-[#c4cede]">Tamanhos disponíveis *</p>
          <div className="flex flex-wrap gap-1.5">
            {sizeOptions.map((size) => {
              const active = sizes.includes(size);
              return (
                <button key={size} type="button" aria-pressed={active}
                  aria-label={`Tamanho ${size}`}
                  className={`chip min-h-10 border px-3.5 text-sm ${active
                    ? "border-[rgba(10,132,255,.6)] bg-[rgba(10,132,255,.18)] text-white"
                    : "border-[var(--border)] bg-white/[.03] text-[#c4cede]"}`}
                  onClick={() => toggleSize(size)}>
                  {size}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-xs text-[var(--dim)]">Toque nos tamanhos que a loja tem dessa peça.</p>
        </div>
        <div className="flex items-center gap-4">
          {photoPreview
            ? <img src={photoPreview} alt="Imagem do produto" className="h-24 w-24 rounded-xl object-cover" />
            : <span className="flex h-24 w-24 items-center justify-center rounded-xl border border-dashed border-[var(--border)] text-[var(--dim)]"><Camera size={28} /></span>}
          <div className="space-y-2">
            <p className="text-sm font-semibold text-[#c4cede]">Imagem do produto</p>
            <label className="btn-ghost cursor-pointer text-sm">
              <Camera size={15} /> {photoPreview ? "Trocar foto da galeria" : "Pegar foto da galeria"}
              <input type="file" accept="image/*" className="hidden" aria-label="Imagem do produto" onChange={pickPhoto} />
            </label>
            {photoPreview && (
              <button type="button" className="block text-sm font-semibold text-red-300"
                onClick={() => { setPhoto(null); setPhotoPreview(""); setRemovePhoto(true); }}>
                Remover foto
              </button>
            )}
            <p className="max-w-56 text-xs text-[var(--dim)]">A foto fica salva no sistema e continua no estoque ao sair e entrar de novo.</p>
          </div>
        </div>
        <Field label="Descrição (opcional)">
          <textarea className="input" value={description}
            onChange={(e) => setDescription(e.target.value)} aria-label="Descrição"
            placeholder="Não é obrigatório escrever uma descrição." />
        </Field>
        <FormActions onCancel={onClose} submitLabel={editing ? "Salvar alterações" : "Cadastrar produto"} busy={save.isPending} />
      </form>
    </Modal>
  );
}

function StockMoveForm({ data, token, user, product, onClose }: ViewProps & { product: Row; onClose: () => void }) {
  const notify = useNotify();
  const variants = variantsOf(data, product.id);
  const [variantId, setVariantId] = useState<number>(variants[0] ? n(variants[0].id) : 0);
  const [kind, setKind] = useState<"entrada" | "saida">("entrada");
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState("");
  const [allowNegative, setAllowNegative] = useState(false);
  const move = useAction(
    () => api.adjustStock({
      token, variantId, delta: kind === "entrada" ? quantity : -quantity,
      reason: reason || (kind === "entrada" ? "Entrada manual" : "Saída manual"), allowNegative,
    }),
    "Movimentação registrada.",
    () => onClose(),
  );
  return (
    <Modal title={`Estoque — ${s(product.name)}`} onClose={onClose}>
      {variants.length === 0 ? (
        <Empty title="Sem estoque cadastrado" text="Edite o produto e informe cores, tamanhos e a quantidade de peças para movimentar o estoque." />
      ) : (
        <form className="space-y-3" onSubmit={(e) => {
          e.preventDefault();
          if (!variantId || quantity <= 0) { notify("Informe a variação e a quantidade.", "error"); return; }
          move.mutate(undefined as never);
        }}>
          <Field label="Produto em estoque">
            <select className="input" aria-label="Produto em estoque" value={variantId} onChange={(e) => setVariantId(Number(e.target.value))}>
              {variants.map((v) => (
                <option key={n(v.id)} value={n(v.id)}>
                  {[s(v.color) ? `Cores: ${s(v.color)}` : "", s(v.size) ? `Tamanhos: ${s(v.size)}` : ""].filter(Boolean).join(" · ") || "Único"} — {n(v.quantity)} peça(s)
                </option>
              ))}
            </select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tipo de movimentação">
              <select className="input" aria-label="Tipo de movimentação" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
                <option value="entrada">Entrada de mercadoria</option>
                <option value="saida">Saída de mercadoria</option>
              </select>
            </Field>
            <Field label="Quantidade">
              <NumberInput value={quantity} onChange={setQuantity} max={100000} ariaLabel="Quantidade" />
            </Field>
          </div>
          <Field label="Motivo">
            <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Motivo"
              placeholder="Ex.: reposição, peça danificada…" />
          </Field>
          {user.role === "admin" && kind === "saida" && (
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={allowNegative} onChange={(e) => setAllowNegative(e.target.checked)} className="h-5 w-5 accent-[#0a84ff]" />
              Autorizar estoque negativo (administrador)
            </label>
          )}
          <FormActions onCancel={onClose} submitLabel="Registrar movimentação" busy={move.isPending} />
        </form>
      )}
    </Modal>
  );
}

// ---------------- Despesas ----------------
export function Expenses(props: ViewProps) {
  const { data, fileUrls, token } = props;
  const [tab, setTab] = useState<"todas" | "paga" | "pendente" | "vencida">("todas");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const remove = useAction((id: number) => api.deleteExpense({ token, id }), "Despesa excluída.", () => setDeleting(null));
  const markPaid = useAction(
    (e: Row) => api.saveExpense({
      token, id: n(e.id), name: s(e.name), category: s(e.category), description: s(e.description),
      amountCents: n(e.amount_cents), launchedDate: s(e.launched_date), dueDate: s(e.due_date),
      paymentMethod: s(e.payment_method), status: "paga",
    }),
    "Despesa marcada como paga.",
  );
  const expenses = (data.expenses ?? []).filter((e) => {
    if (tab === "paga") return s(e.status) === "paga";
    if (tab === "pendente") return s(e.status) !== "paga" && !isOverdue(s(e.due_date));
    if (tab === "vencida") return s(e.status) !== "paga" && isOverdue(s(e.due_date));
    return true;
  }).filter((e) => !search || `${s(e.name)} ${s(e.category)}`.toLowerCase().includes(search.toLowerCase()));
  const month = financeStats(data, { from: monthStart(todayStr()), to: monthEnd(todayStr()), label: "Mês" });

  return (
    <div className="fade-up space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">Despesas</h1>
          <p className="text-sm text-[var(--dim)]">
            Pagas no mês: <strong className="tnum text-red-300">{brl(month.expensesPaid)}</strong> ·
            pendentes: <strong className="tnum text-amber-300">{brl(month.expensesPending)}</strong>
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={() => { setEditing(null); setShowForm(true); }}>
          <Plus size={18} /> Nova despesa
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Tabs tabs={[
          { key: "todas", label: "Todas" }, { key: "paga", label: "Pagas" },
          { key: "pendente", label: "Pendentes" }, { key: "vencida", label: "Vencidas" },
        ]} active={tab} onChange={setTab} />
        <SearchInput value={search} onChange={setSearch} placeholder="Buscar despesa ou categoria…" />
      </div>
      <section className="panel overflow-hidden">
        {expenses.length === 0 ? (
          <Empty title="Nenhuma despesa aqui" text="Registre aluguel, energia, compras de mercadorias e outras despesas da loja."
            action={<button type="button" className="btn-primary mt-2" onClick={() => setShowForm(true)}><Plus size={17} /> Nova despesa</button>} />
        ) : (
          <ul className="divide-y divide-[rgba(28,39,64,.6)]">
            {expenses.map((e) => {
              const overdue = s(e.status) !== "paga" && isOverdue(s(e.due_date));
              const attachment = e.attachment_key ? fileUrls[s(e.attachment_key)] : undefined;
              return (
                <li key={n(e.id)} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="font-bold">{s(e.name)}</p>
                    <p className="text-xs text-[var(--dim)]">
                      {s(e.category)} · lançamento {fmtDate(s(e.launched_date))}
                      {s(e.due_date) ? ` · vencimento ${fmtDate(s(e.due_date))}` : ""}
                      {s(e.payment_method) ? ` · ${PAYMENT_LABELS[s(e.payment_method)] ?? s(e.payment_method)}` : ""}
                    </p>
                    {s(e.description) && <p className="text-sm text-[#c4cede]">{s(e.description)}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <strong className="tnum">{brl(n(e.amount_cents))}</strong>
                    <StatusChip status={overdue ? "vencida" : s(e.status)} />
                    {attachment && (
                      <a className="btn-ghost !min-h-9 !px-2.5" href={attachment} target="_blank" rel="noreferrer" aria-label="Ver comprovante">
                        <Paperclip size={15} />
                      </a>
                    )}
                    {s(e.status) !== "paga" && (
                      <button type="button" className="btn-success !min-h-9 text-sm" onClick={() => markPaid.mutate(e)}>Pagar</button>
                    )}
                    <button type="button" className="btn-ghost !min-h-9 !px-2.5" aria-label={`Editar ${s(e.name)}`}
                      onClick={() => { setEditing(e); setShowForm(true); }}>
                      <Pencil size={15} />
                    </button>
                    <button type="button" className="btn-ghost !min-h-9 !px-2.5 text-red-300" aria-label={`Excluir ${s(e.name)}`}
                      onClick={() => setDeleting(e)}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {showForm && <ExpenseForm {...props} editing={editing} onClose={() => setShowForm(false)} />}
      {deleting && (
        <Confirm title="Excluir despesa" danger confirmLabel="Excluir"
          text={`Excluir “${s(deleting.name)}” (${brl(n(deleting.amount_cents))})? A exclusão fica registrada na auditoria.`}
          onClose={() => setDeleting(null)} onConfirm={() => remove.mutate(n(deleting.id))} />
      )}
    </div>
  );
}

function ExpenseForm({ token, editing, onClose }: ViewProps & { editing: Row | null; onClose: () => void }) {
  const notify = useNotify();
  const [name, setName] = useState(editing ? s(editing.name) : "");
  const [category, setCategory] = useState(editing ? s(editing.category) : "Outras despesas");
  const [description, setDescription] = useState(editing ? s(editing.description) : "");
  const [amount, setAmount] = useState(editing ? n(editing.amount_cents) : 0);
  const [launched, setLaunched] = useState(editing ? s(editing.launched_date) : todayStr());
  const [due, setDue] = useState(editing ? s(editing.due_date) : "");
  const [method, setMethod] = useState(editing ? s(editing.payment_method) : "pix");
  const [status, setStatus] = useState<"paga" | "pendente">(editing && s(editing.status) === "paga" ? "paga" : "pendente");
  const [attachment, setAttachment] = useState<{ base64: string; mime: string } | null>(null);
  const save = useAction(
    () => api.saveExpense({
      token, id: editing ? n(editing.id) : null, name, category, description, amountCents: amount,
      launchedDate: launched, dueDate: due, paymentMethod: method, status,
      attachmentBase64: attachment?.base64, attachmentMime: attachment?.mime,
    }),
    editing ? "Despesa atualizada." : "Despesa registrada.",
    () => onClose(),
  );
  return (
    <Modal title={editing ? "Editar despesa" : "Nova despesa"} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        if (name.trim().length < 2) { notify("Informe o nome da despesa.", "error"); return; }
        if (amount <= 0) { notify("Informe o valor da despesa.", "error"); return; }
        save.mutate(undefined as never);
      }}>
        <Field label="Nome da despesa *"><input className="input" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nome da despesa" placeholder="Ex.: Aluguel da loja" /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Categoria">
            <select className="input" aria-label="Categoria" value={category} onChange={(e) => setCategory(e.target.value)}>
              {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Valor *"><MoneyInput value={amount} onChange={setAmount} ariaLabel="Valor da despesa" /></Field>
          <Field label="Data de lançamento"><input className="input" type="date" value={launched} aria-label="Data de lançamento" onChange={(e) => setLaunched(e.target.value)} /></Field>
          <Field label="Data de vencimento"><input className="input" type="date" value={due} aria-label="Data de vencimento" onChange={(e) => setDue(e.target.value)} /></Field>
          <Field label="Forma de pagamento">
            <select className="input" aria-label="Forma de pagamento" value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="pix">Pix</option><option value="dinheiro">Dinheiro</option>
              <option value="debito">Cartão de débito</option><option value="credito">Cartão de crédito</option>
              <option value="boleto">Boleto</option>
            </select>
          </Field>
          <Field label="Status">
            <select className="input" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
              <option value="pendente">Pendente</option>
              <option value="paga">Paga</option>
            </select>
          </Field>
        </div>
        <Field label="Descrição"><textarea className="input" value={description} onChange={(e) => setDescription(e.target.value)} aria-label="Descrição" /></Field>
        <Field label="Comprovante (foto ou PDF)">
          <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="input" aria-label="Comprovante"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              if (file.size > 3_000_000) { notify("O comprovante deve ter no máximo 3 MB.", "error"); return; }
              setAttachment(await fileToBase64(file));
            }} />
        </Field>
        <FormActions onCancel={onClose} submitLabel={editing ? "Salvar alterações" : "Registrar despesa"} busy={save.isPending} />
      </form>
    </Modal>
  );
}

// ---------------- Financeiro, metas e mais vendidos ----------------
export function Finance(props: ViewProps) {
  const { data, token } = props;
  const [kind, setKind] = useState("mes");
  const [customFrom, setCustomFrom] = useState(addDays(todayStr(), -29));
  const [customTo, setCustomTo] = useState(todayStr());
  const period = periodRange(kind, customFrom, customTo);
  const stats = financeStats(data, period);
  const previous = useMemo(() => {
    const length = Math.round((new Date(`${period.to}T12:00:00`).getTime() - new Date(`${period.from}T12:00:00`).getTime()) / 86400000) + 1;
    return financeStats(data, { from: addDays(period.from, -length), to: addDays(period.from, -1), label: "Anterior" });
  }, [data, period.from, period.to]);

  const monthlyChart = useMemo(() => {
    const rows: { label: string; faturamento: number; despesas: number; lucro: number }[] = [];
    const nowDate = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(nowDate.getFullYear(), nowDate.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
      const m = financeStats(data, { from: key, to: monthEnd(key), label: key });
      rows.push({
        label: d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""),
        faturamento: m.revenue, despesas: m.expensesPaid, lucro: m.netProfit,
      });
    }
    return rows;
  }, [data]);

  const [showGoal, setShowGoal] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Row | null>(null);
  const deleteGoal = useAction((id: number) => api.deleteGoal({ token, id }), "Meta excluída.");

  const topProducts = useMemo(() => {
    const sales = (data.sales ?? []).filter((v) =>
      s(v.status) !== "cancelada" && dateStrOf(n(v.sold_at)) >= period.from && dateStrOf(n(v.sold_at)) <= period.to);
    const saleIds = new Set(sales.map((v) => n(v.id)));
    const map = new Map<string, { name: string; productId: number; qty: number; revenue: number; profit: number; sizes: Map<string, number>; colors: Map<string, number> }>();
    for (const item of data.saleItems ?? []) {
      if (!saleIds.has(n(item.sale_id))) continue;
      const key = s(item.description);
      const current = map.get(key) ?? { name: key, productId: n(item.product_id), qty: 0, revenue: 0, profit: 0, sizes: new Map(), colors: new Map() };
      current.qty += n(item.quantity);
      current.revenue += n(item.quantity) * n(item.unit_price_cents);
      current.profit += n(item.quantity) * (n(item.unit_price_cents) - n(item.unit_cost_cents));
      if (s(item.size)) current.sizes.set(s(item.size), (current.sizes.get(s(item.size)) ?? 0) + n(item.quantity));
      if (s(item.color)) current.colors.set(s(item.color), (current.colors.get(s(item.color)) ?? 0) + n(item.quantity));
      map.set(key, current);
    }
    const best = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "—";
    return [...map.values()].sort((a, b) => b.qty - a.qty)
      .map((p) => ({ ...p, bestSize: best(p.sizes), bestColor: best(p.colors) }));
  }, [data, period.from, period.to]);

  const delta = previous.revenue > 0 ? ((stats.revenue - previous.revenue) / previous.revenue) * 100 : null;

  return (
    <div className="fade-up space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold">Financeiro</h1>
        <p className="text-sm text-[var(--dim)]">Faturamento, recebimentos, despesas e lucro — sem confundir venda com dinheiro recebido.</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Tabs tabs={[
          { key: "hoje", label: "Hoje" }, { key: "ontem", label: "Ontem" },
          { key: "7d", label: "7 dias" }, { key: "30d", label: "30 dias" },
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

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={`Faturamento (${period.label.toLowerCase()})`} value={brl(stats.revenue)}
          sub={delta === null ? `${stats.salesCount} venda(s)` : `${delta >= 0 ? "+" : ""}${delta.toFixed(1)}% vs. período anterior`} tone="blue" />
        <Kpi label="Recebido no período" value={brl(stats.received)} sub="Dinheiro que efetivamente entrou" tone="green" />
        <Kpi label="A receber (em aberto)" value={brl(stats.receivable)} sub="Fiado + parcelas pendentes" tone="amber" />
        <Kpi label="Custo das mercadorias" value={brl(stats.cogs)} sub="Custo das peças vendidas" />
        <Kpi label="Despesas pagas" value={brl(stats.expensesPaid)} sub={`${brl(stats.expensesPending)} pendentes`} tone="red" />
        <Kpi label="Lucro bruto" value={brl(stats.grossProfit)} sub="Faturamento − custo das peças" tone={stats.grossProfit >= 0 ? "green" : "red"} />
        <Kpi label="Lucro líquido" value={brl(stats.netProfit)} sub="Lucro bruto − despesas pagas" tone={stats.netProfit >= 0 ? "green" : "red"} />
        <Kpi label="Margem de lucro" value={`${stats.margin.toFixed(1)}%`} sub="Lucro líquido sobre o faturamento" tone="blue" />
      </div>

      <section className="panel p-5">
        <h2 className="font-display mb-4 flex items-center gap-2 font-bold">
          <Wallet size={18} className="text-[var(--accent2)]" /> Últimos 6 meses — faturamento, despesas e lucro
        </h2>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={monthlyChart} margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="#1c2740" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: "#8b96b0", fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: "#8b96b0", fontSize: 11 }} axisLine={false} tickLine={false} width={52}
                tickFormatter={(v: number) => `R$ ${Math.round(v / 100)}`} />
              <Tooltip {...chartTooltip} />
              <Bar dataKey="faturamento" name="Faturamento" fill="#0a84ff" radius={[5, 5, 0, 0]} />
              <Bar dataKey="despesas" name="Despesas pagas" fill="#ef4444" radius={[5, 5, 0, 0]} />
              <Bar dataKey="lucro" name="Lucro líquido" fill="#22c55e" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="panel p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display flex items-center gap-2 font-bold">
            <Target size={18} className="text-[var(--accent2)]" /> Metas da loja
          </h2>
          <button type="button" className="btn-primary !min-h-10 text-sm" onClick={() => { setEditingGoal(null); setShowGoal(true); }}>
            <Plus size={16} /> Nova meta
          </button>
        </div>
        {(data.goals ?? []).length === 0 ? (
          <Empty title="Nenhuma meta cadastrada" text="Defina uma meta diária, semanal ou mensal e acompanhe o progresso automaticamente." />
        ) : (
          <ul className="space-y-4">
            {(data.goals ?? []).map((g) => {
              const p = goalProgress(data, g);
              const labels: Record<string, string> = { diaria: "Diária", semanal: "Semanal", mensal: "Mensal" };
              return (
                <li key={n(g.id)} className="rounded-xl border border-[var(--border)] bg-white/[.02] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold">
                      Meta {labels[s(g.period)] ?? s(g.period)} — {brl(p.target)}
                      <span className="ml-2 text-xs font-semibold text-[var(--dim)]">{fmtDate(s(g.starts_on))} a {fmtDate(s(g.ends_on))}</span>
                    </p>
                    <span className="flex items-center gap-2">
                      <strong className="tnum text-[var(--accent2)]">{p.percent.toFixed(1)}%</strong>
                      <button type="button" className="btn-ghost !min-h-8 !px-2" aria-label="Editar meta"
                        onClick={() => { setEditingGoal(g); setShowGoal(true); }}><Pencil size={14} /></button>
                      <button type="button" className="btn-ghost !min-h-8 !px-2 text-red-300" aria-label="Excluir meta"
                        onClick={() => deleteGoal.mutate(n(g.id))}><Trash2 size={14} /></button>
                    </span>
                  </div>
                  <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/[.06]">
                    <div className="h-full bg-gradient-to-r from-[#0a84ff] to-[#22d3ee]" style={{ width: `${p.percent}%` }} />
                  </div>
                  <p className="mt-2 text-sm text-[var(--dim)]">
                    Alcançado <strong className="tnum text-white">{brl(p.achieved)}</strong> · faltam{" "}
                    <strong className="tnum text-white">{brl(p.remaining)}</strong> · média diária necessária{" "}
                    <strong className="tnum text-white">{brl(p.dailyNeeded)}</strong> · projeção{" "}
                    <strong className="tnum text-white">{brl(p.projection)}</strong>
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="panel p-5">
        <h2 className="font-display mb-4 flex items-center gap-2 font-bold">
          <Trophy size={18} className="text-amber-400" /> Produtos mais vendidos — {period.label.toLowerCase()}
        </h2>
        {topProducts.length === 0 ? (
          <Empty title="Sem vendas no período" text="O ranking de produtos mais vendidos aparece conforme as vendas são registradas." />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table min-w-[640px]">
              <thead>
                <tr><th>#</th><th>Produto</th><th>Qtd.</th><th>Faturamento</th><th>Lucro estimado</th><th>Tamanho</th><th>Cor</th></tr>
              </thead>
              <tbody>
                {topProducts.slice(0, 15).map((p, i) => {
                  const product = (data.products ?? []).find((x) => n(x.id) === p.productId);
                  const photo = product?.photo_key ? props.fileUrls[s(product.photo_key)] : undefined;
                  return (
                    <tr key={p.name}>
                      <td className="font-extrabold text-[var(--accent2)]">{i + 1}</td>
                      <td>
                        <span className="flex items-center gap-2.5">
                          {photo && <img src={photo} alt={p.name} className="h-9 w-9 rounded-md object-cover" />}
                          <span className="font-semibold">{p.name}</span>
                        </span>
                      </td>
                      <td className="tnum">{p.qty}</td>
                      <td className="tnum">{brl(p.revenue)}</td>
                      <td className="tnum text-emerald-300">{brl(p.profit)}</td>
                      <td>{p.bestSize}</td>
                      <td>{p.bestColor}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showGoal && <GoalForm {...props} editing={editingGoal} onClose={() => setShowGoal(false)} />}
    </div>
  );
}

function GoalForm({ token, editing, onClose }: ViewProps & { editing: Row | null; onClose: () => void }) {
  const notify = useNotify();
  const [period, setPeriod] = useState<"diaria" | "semanal" | "mensal">(
    editing ? (s(editing.period) as "diaria" | "semanal" | "mensal") : "mensal");
  const [target, setTarget] = useState(editing ? n(editing.target_cents) : 0);
  const [starts, setStarts] = useState(editing ? s(editing.starts_on) : monthStart(todayStr()));
  const [ends, setEnds] = useState(editing ? s(editing.ends_on) : monthEnd(todayStr()));
  const save = useAction(
    () => api.saveGoal({ token, id: editing ? n(editing.id) : null, period, targetCents: target, startsOn: starts, endsOn: ends }),
    editing ? "Meta atualizada." : "Meta cadastrada.",
    () => onClose(),
  );
  function applyPeriod(next: "diaria" | "semanal" | "mensal") {
    setPeriod(next);
    const today = todayStr();
    if (next === "diaria") { setStarts(today); setEnds(today); }
    if (next === "semanal") { setStarts(today); setEnds(addDays(today, 6)); }
    if (next === "mensal") { setStarts(monthStart(today)); setEnds(monthEnd(today)); }
  }
  return (
    <Modal title={editing ? "Editar meta" : "Nova meta"} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        if (target <= 0) { notify("Informe o valor da meta.", "error"); return; }
        save.mutate(undefined as never);
      }}>
        <Field label="Período da meta">
          <select className="input" aria-label="Período da meta" value={period}
            onChange={(e) => applyPeriod(e.target.value as typeof period)}>
            <option value="diaria">Diária</option>
            <option value="semanal">Semanal</option>
            <option value="mensal">Mensal</option>
          </select>
        </Field>
        <Field label="Valor da meta *"><MoneyInput value={target} onChange={setTarget} ariaLabel="Valor da meta" /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Início"><input className="input" type="date" value={starts} aria-label="Início da meta" onChange={(e) => setStarts(e.target.value)} /></Field>
          <Field label="Fim"><input className="input" type="date" value={ends} aria-label="Fim da meta" onChange={(e) => setEnds(e.target.value)} /></Field>
        </div>
        <FormActions onCancel={onClose} submitLabel={editing ? "Salvar alterações" : "Cadastrar meta"} busy={save.isPending} />
      </form>
    </Modal>
  );
}
