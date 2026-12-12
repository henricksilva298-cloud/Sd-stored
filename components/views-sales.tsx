import { useMemo, useState, type FormEvent } from "react";
import {
Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import {
AlertTriangle, ArrowRight, BadgeCheck, Banknote, Boxes, CalendarClock, CreditCard,
Download, HandCoins, MessageCircle, Plus, Receipt, ShoppingBag, ShoppingCart,
Target, Trash2, TrendingUp, Users, Wallet, XCircle,
} from "lucide-react";
import { api } from "./api";
import { useAction, stockTotal, type ViewProps } from "./common";
import { Empty, Field, FormActions, Kpi, Modal, MoneyInput, NumberInput, SearchInput, StatusChip, Tabs, useNotify } from "./components";
import {
addDays, brl, buildPdfBlob, dateStrOf, financeStats, firstName, fmtDate, fmtDateTime, fmtTime,
isOverdue, monthEnd, monthStart, n, PAYMENT_LABELS, s, saveFile, todayStr, whatsLink, type Row,
} from "./lib";
import { logoUrl } from "../lib/assets";


const chartTooltip = {
  contentStyle: { background: "#0b0f1a", border: "1px solid #1c2740", borderRadius: 10, color: "#f5f8ff" },
  formatter: (value: unknown) => [brl(Number(value) || 0), ""],
};

export function goalProgress(data: ViewProps["data"], goal: Row) {
  const period = { from: s(goal.starts_on), to: s(goal.ends_on), label: "" };
  const stats = financeStats(data, period);
  const target = n(goal.target_cents);
  const today = todayStr();
  const totalDays = Math.max(1, Math.round((new Date(`${period.to}T12:00:00`).getTime() - new Date(`${period.from}T12:00:00`).getTime()) / 86400000) + 1);
  const elapsed = Math.min(totalDays, Math.max(0, Math.round((new Date(`${today}T12:00:00`).getTime() - new Date(`${period.from}T12:00:00`).getTime()) / 86400000) + 1));
  const remainingDays = Math.max(0, totalDays - elapsed);
  const remaining = Math.max(0, target - stats.revenue);
  return {
    achieved: stats.revenue, target, remaining,
    percent: target > 0 ? Math.min(100, (stats.revenue / target) * 100) : 0,
    dailyNeeded: remainingDays > 0 ? Math.ceil(remaining / remainingDays) : remaining,
    projection: elapsed > 0 ? Math.round((stats.revenue / elapsed) * totalDays) : 0,
    remainingDays,
  };
}

export function Dashboard({ data, fileUrls, user, go }: ViewProps) {
  const [range, setRange] = useState("30");
  const today = todayStr();
  const day = financeStats(data, { from: today, to: today, label: "Hoje" });
  const month = financeStats(data, { from: monthStart(today), to: monthEnd(today), label: "Mês" });
  const pendingCustomers = useMemo(() => {
    const ids = new Set<string>();
    for (const d of data.debts ?? []) if (["pendente", "parcial"].includes(s(d.status))) ids.add(s(d.customer_name));
    for (const i of data.installments ?? []) if (n(i.paid_cents) < n(i.amount_cents)) ids.add(s(i.customer_name));
    return ids.size;
  }, [data]);
  const lowStock = (data.products ?? []).filter(
    (p) => n(p.archived) === 0 && stockTotal(data, p.id) <= n(p.low_stock_threshold));
  const monthlyGoal = (data.goals ?? []).find(
    (g) => s(g.period) === "mensal" && s(g.starts_on) <= today && s(g.ends_on) >= today);
  const goal = monthlyGoal ? goalProgress(data, monthlyGoal) : null;

  const chartData = useMemo(() => {
    const days = Number(range);
    const rows: { label: string; vendas: number; despesas: number; lucro: number }[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const date = addDays(today, -i);
      const stats = financeStats(data, { from: date, to: date, label: date });
      rows.push({
        label: fmtDate(date).slice(0, 5),
        vendas: stats.revenue, despesas: stats.expensesPaid, lucro: stats.netProfit,
      });
    }
    return rows;
  }, [data, range, today]);

  const topProducts = useMemo(() => {
    const from = addDays(today, -29);
    const sales = (data.sales ?? []).filter((v) => s(v.status) !== "cancelada" && dateStrOf(n(v.sold_at)) >= from);
    const saleIds = new Set(sales.map((v) => n(v.id)));
    const map = new Map<string, { name: string; qty: number; revenue: number; productId: number }>();
    for (const item of data.saleItems ?? []) {
      if (!saleIds.has(n(item.sale_id))) continue;
      const key = s(item.description);
      const current = map.get(key) ?? { name: key, qty: 0, revenue: 0, productId: n(item.product_id) };
      current.qty += n(item.quantity);
      current.revenue += n(item.quantity) * n(item.unit_price_cents);
      map.set(key, current);
    }
    return [...map.values()].sort((a, b) => b.qty - a.qty).slice(0, 3);
  }, [data, today]);

  const recentSales = (data.sales ?? []).slice(0, 5);
  const isSeller = user.role === "vendedor";

  return (
    <div className="fade-up space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold sm:text-3xl">
          {user.role === "admin" ? "Olá, Sandryelton futuro milionário!" : `Olá, ${firstName(user.name)}!`} <BadgeCheck className="mb-1 inline text-[var(--accent)]" size={22} />
        </h1>
        <p className="mt-1 text-sm text-[var(--dim)]">Aqui está o resumo da sua loja hoje, {fmtDate(today)}.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Faturamento do dia" value={brl(day.revenue)} sub={`${day.salesCount} venda(s) hoje`} tone="blue" />
        <Kpi label="Faturamento do mês" value={brl(month.revenue)} sub={`${month.salesCount} venda(s) no mês`} tone="blue" />
        {!isSeller && <Kpi label="Lucro líquido do dia" value={brl(day.netProfit)} sub="Após custo e despesas pagas" tone={day.netProfit >= 0 ? "green" : "red"} />}
        {!isSeller && <Kpi label="Lucro líquido do mês" value={brl(month.netProfit)} sub={`Margem de ${month.margin.toFixed(1)}%`} tone={month.netProfit >= 0 ? "green" : "red"} />}
        <Kpi label="Produtos vendidos (mês)" value={String(month.itemsSold)} sub="Peças nas vendas do mês" />
        <Kpi label="Clientes cadastrados" value={String((data.customers ?? []).length)} sub={`${pendingCustomers} com pagamento pendente`} />
        <Kpi label="Total a receber" value={brl(month.receivable)} sub="Fiado + parcelas em aberto" tone="amber" />
        {!isSeller && <Kpi label="Despesas do mês (pagas)" value={brl(month.expensesPaid)} sub={`${brl(month.expensesPending)} pendentes`} tone="red" />}
      </div>

      {goal && monthlyGoal ? (
        <section className="panel p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display flex items-center gap-2 text-base font-bold">
              <Target size={19} className="text-[var(--accent2)]" /> Meta mensal — {brl(goal.target)}
            </h2>
            <span className="tnum text-sm font-bold text-[var(--accent2)]">{goal.percent.toFixed(1)}% alcançado</span>
          </div>
          <div className="mt-3 h-3 overflow-hidden rounded-full bg-white/[.06]">
            <div className="h-full rounded-full bg-gradient-to-r from-[#0a84ff] to-[#22d3ee] transition-all" style={{ width: `${goal.percent}%` }} />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <p>Alcançado<br /><strong className="tnum">{brl(goal.achieved)}</strong></p>
            <p>Faltam<br /><strong className="tnum">{brl(goal.remaining)}</strong></p>
            <p>Média diária necessária<br /><strong className="tnum">{brl(goal.dailyNeeded)}</strong></p>
            <p>Projeção do mês<br /><strong className="tnum">{brl(goal.projection)}</strong></p>
          </div>
        </section>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-3">
        <section className="panel p-5 xl:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display flex items-center gap-2 text-base font-bold">
              <TrendingUp size={19} className="text-[var(--accent2)]" /> Desempenho de vendas
            </h2>
            <Tabs tabs={[{ key: "7", label: "7 dias" }, { key: "30", label: "30 dias" }, { key: "90", label: "90 dias" }]}
              active={range} onChange={setRange} />
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0a84ff" stopOpacity={0.45} />
                    <stop offset="100%" stopColor="#0a84ff" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#1c2740" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: "#8b96b0", fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={28} />
                <YAxis tick={{ fill: "#8b96b0", fontSize: 11 }} axisLine={false} tickLine={false} width={52}
                  tickFormatter={(v: number) => `R$ ${Math.round(v / 100)}`} />
                <Tooltip {...chartTooltip} />
                <Area type="monotone" dataKey="vendas" name="Faturamento" stroke="#1493ff" strokeWidth={2.5} fill="url(#salesFill)" />
                {!isSeller && <Area type="monotone" dataKey="lucro" name="Lucro líquido" stroke="#22c55e" strokeWidth={2} fill="transparent" />}
                {!isSeller && <Area type="monotone" dataKey="despesas" name="Despesas pagas" stroke="#ef4444" strokeWidth={2} fill="transparent" />}
              </AreaChart>
            </ResponsiveContainer>
          </div>
          {month.revenue === 0 && (
            <p className="mt-3 text-sm text-[var(--dim)]">
              Ainda não há vendas registradas neste período. Registre a primeira venda para ver o desempenho da loja aqui.
            </p>
          )}
        </section>

        <section className="panel p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display flex items-center gap-2 text-base font-bold">
              <ShoppingBag size={19} className="text-[var(--accent2)]" /> Mais vendidos
            </h2>
            <button type="button" className="text-sm font-bold text-[var(--accent2)]" onClick={() => go("relatorios")}>
              Ver todos <ArrowRight className="inline" size={15} />
            </button>
          </div>
          {topProducts.length === 0 ? (
            <Empty title="Sem vendas ainda" text="Os produtos mais vendidos dos últimos 30 dias aparecem aqui." />
          ) : (
            <ul className="space-y-3">
              {topProducts.map((p) => {
                const product = (data.products ?? []).find((x) => n(x.id) === p.productId);
                const photo = product?.photo_key ? fileUrls[s(product.photo_key)] : undefined;
                return (
                  <li key={p.name} className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-white/[.02] p-3">
                    {photo
                      ? <img src={photo} alt={p.name} className="h-14 w-14 rounded-lg object-cover" />
                      : <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-white/[.05] text-[var(--dim)]"><ShoppingBag size={22} /></span>}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold">{p.name}</p>
                      <p className="text-xs text-[var(--dim)]">{p.qty} venda(s) em 30 dias</p>
                    </div>
                    <strong className="tnum text-sm text-[var(--accent2)]">{brl(p.revenue)}</strong>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-5 overflow-hidden rounded-xl border border-[rgba(10,132,255,.35)] bg-gradient-to-br from-[#071426] to-[#0a1f3d] p-4">
            <div className="flex items-center gap-3">
              <img src={logoUrl} alt="SD STORED" className="h-14 w-14 rounded-full object-cover" />
              <div>
                <p className="font-display font-extrabold leading-tight">ESTILO, QUALIDADE<br />E ATITUDE EM<br /><span className="text-[var(--accent2)]">UM SÓ LUGAR!</span></p>
              </div>
            </div>
            <button type="button" className="btn-primary mt-4 w-full" onClick={() => go("vendas")}>
              <ShoppingCart size={17} /> Registrar venda
            </button>
          </div>
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="panel p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display flex items-center gap-2 text-base font-bold">
              <AlertTriangle size={18} className="text-amber-400" /> Estoque em alerta
            </h2>
            <button type="button" className="text-sm font-bold text-[var(--accent2)]" onClick={() => go("estoque")}>
              Ver estoque <ArrowRight className="inline" size={15} />
            </button>
          </div>
          {lowStock.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--dim)]">Nenhum produto com estoque baixo no momento.</p>
          ) : (
            <ul className="divide-y divide-[rgba(28,39,64,.6)]">
              {lowStock.slice(0, 6).map((p) => (
                <li key={n(p.id)} className="flex items-center justify-between gap-3 py-3">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{s(p.name)}</span>
                    <span className="text-xs text-[var(--dim)]">{s(p.category) || "Sem categoria"}</span>
                  </span>
                  <span className="chip border border-red-500/40 bg-red-500/15 text-red-300">{stockTotal(data, p.id)} un.</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display flex items-center gap-2 text-base font-bold">
              <Receipt size={18} className="text-[var(--accent2)]" /> Últimas vendas
            </h2>
            <button type="button" className="text-sm font-bold text-[var(--accent2)]" onClick={() => go("vendas")}>
              Ver todas <ArrowRight className="inline" size={15} />
            </button>
          </div>
          {recentSales.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--dim)]">Nenhuma venda registrada ainda.</p>
          ) : (
            <ul className="divide-y divide-[rgba(28,39,64,.6)]">
              {recentSales.map((v) => (
                <li key={n(v.id)} className="flex items-center justify-between gap-3 py-3">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">#{n(v.id)} — {s(v.customer_name) || "Cliente não informado"}</span>
                    <span className="text-xs text-[var(--dim)]">
                      {fmtDate(dateStrOf(n(v.sold_at)))} às {fmtTime(n(v.sold_at))} · {PAYMENT_LABELS[s(v.payment_method)] ?? s(v.payment_method)}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <strong className="tnum">{brl(n(v.total_cents))}</strong>
                    <StatusChip status={s(v.status)} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

interface SaleItemDraft {
  productId: number | null; variantId: number | null; description: string;
  size: string; color: string; quantity: number; unitPriceCents: number; unitCostCents: number;
}

export function SaleReceipt({ data, sale, onClose }: { data: ViewProps["data"]; sale: Row; onClose: () => void }) {
  const notify = useNotify();
  const items = (data.saleItems ?? []).filter((i) => n(i.sale_id) === n(sale.id));

  // "Imprimir comprovante" gera um arquivo PDF de verdade para salvar no
  // celular (folha de compartilhamento) ou baixar no computador.
  async function printReceipt() {
    const blob = buildPdfBlob(
      `SD STORED - Comprovante de venda #${n(sale.id)}`,
      `${fmtDateTime(n(sale.sold_at))} - Cliente: ${s(sale.customer_name) || "Não informado"}`,
      [
        {
          title: "Dados da venda",
          rows: [
            ["Campo", "Informação"],
            ["Data", fmtDateTime(n(sale.sold_at))],
            ["Cliente", s(sale.customer_name) || "Não informado"],
            ["Pagamento", PAYMENT_LABELS[s(sale.payment_method)] ?? s(sale.payment_method)],
            ["Atendido por", s(sale.created_by)],
            ...(s(sale.status) === "cancelada" ? [["Situação", "Venda cancelada"]] : []),
          ],
        },
        {
          title: "Peças",
          rows: [
            ["Peça", "Quantidade", "Valor unitário", "Valor"],
            ...items.map((i) => [
              `${s(i.description)}${s(i.size) ? ` (${s(i.size)})` : ""}${s(i.color) ? ` ${s(i.color)}` : ""}`,
              n(i.quantity), brl(n(i.unit_price_cents)), brl(n(i.quantity) * n(i.unit_price_cents)),
            ]),
          ],
        },
        {
          title: "Totais",
          rows: [
            ["", "Valor"],
            ["Subtotal", brl(n(sale.subtotal_cents))],
            ...(n(sale.discount_cents) > 0 ? [["Desconto", `- ${brl(n(sale.discount_cents))}`]] : []),
            ["Total", brl(n(sale.total_cents))],
          ],
        },
      ],
    );
    const result = await saveFile(`sd-stored-comprovante-venda-${n(sale.id)}.pdf`, blob, "application/pdf");
    if (result !== "cancelled") {
      notify(result === "shared"
        ? "Comprovante pronto: escolha onde salvar no celular."
        : "Arquivo do comprovante baixado (PDF).");
    }
  }
  return (
    <Modal title={`Comprovante de venda #${n(sale.id)}`} onClose={onClose}>
      <div className="rounded-xl bg-white p-5 text-black">
        <div className="flex items-center gap-3 border-b border-dashed border-gray-300 pb-4">
          <img src={logoUrl} alt="SD STORED" className="h-14 w-14 rounded-full object-cover" />
          <div>
            <p className="font-display text-lg font-extrabold">SD STORED</p>
            <p className="text-xs text-gray-600">Tecnologia, organização e controle para sua loja.</p>
          </div>
        </div>
        <dl className="space-y-1 py-4 text-sm">
          <div className="flex justify-between"><dt className="text-gray-600">Data</dt><dd className="font-semibold">{fmtDateTime(n(sale.sold_at))}</dd></div>
          <div className="flex justify-between"><dt className="text-gray-600">Cliente</dt><dd className="font-semibold">{s(sale.customer_name) || "Não informado"}</dd></div>
          <div className="flex justify-between"><dt className="text-gray-600">Pagamento</dt><dd className="font-semibold">{PAYMENT_LABELS[s(sale.payment_method)] ?? s(sale.payment_method)}</dd></div>
          <div className="flex justify-between"><dt className="text-gray-600">Atendido por</dt><dd className="font-semibold">{s(sale.created_by)}</dd></div>
        </dl>
        <table className="w-full text-sm">
          <tbody>
            {items.map((i) => (
              <tr key={n(i.id)} className="border-t border-gray-200">
                <td className="py-2">{n(i.quantity)}x {s(i.description)}{s(i.size) ? ` (${s(i.size)})` : ""}{s(i.color) ? ` ${s(i.color)}` : ""}</td>
                <td className="tnum py-2 text-right font-semibold">{brl(n(i.quantity) * n(i.unit_price_cents))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="space-y-1 border-t border-dashed border-gray-300 pt-3 text-sm">
          <div className="flex justify-between"><dt className="text-gray-600">Subtotal</dt><dd className="tnum">{brl(n(sale.subtotal_cents))}</dd></div>
          {n(sale.discount_cents) > 0 && (
            <div className="flex justify-between"><dt className="text-gray-600">Desconto</dt><dd className="tnum">− {brl(n(sale.discount_cents))}</dd></div>
          )}
          <div className="flex justify-between text-base font-extrabold"><dt>Total</dt><dd className="tnum">{brl(n(sale.total_cents))}</dd></div>
        </dl>
        <p className="pt-4 text-center text-xs text-gray-500">Obrigado pela compra!</p>
      </div>
      <div className="no-print mt-4 flex flex-col gap-2 sm:flex-row">
        <button type="button" className="btn-primary flex-1" onClick={() => void printReceipt()}>
          <Download size={16} /> Imprimir comprovante (salvar no celular)
        </button>
        <button type="button" className="btn-ghost flex-1" onClick={onClose}>Fechar</button>
      </div>
      <p className="no-print mt-2 text-center text-xs text-[var(--dim)]">
        Ao tocar em imprimir, o sistema gera um arquivo PDF do comprovante para salvar no celular.
      </p>
    </Modal>
  );
}

export function Sales(props: ViewProps) {
  const { data, token, user } = props;
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [receipt, setReceipt] = useState<Row | null>(null);
  const [cancelling, setCancelling] = useState<Row | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const cancel = useAction(
    (args: { id: number; reason: string }) => api.cancelSale({ token, ...args }),
    "Venda cancelada e estoque estornado.",
    () => setCancelling(null),
  );

  const sales = (data.sales ?? []).filter((v) =>
    !search || `${n(v.id)} ${s(v.customer_name)} ${PAYMENT_LABELS[s(v.payment_method)] ?? ""}`
      .toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="fade-up space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">Vendas</h1>
          <p className="text-sm text-[var(--dim)]">Escreva a peça vendida e o valor, escolha o pagamento e gere o comprovante.</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setShowForm(true)}>
          <Plus size={18} /> Nova venda
        </button>
      </div>
      <SearchInput value={search} onChange={setSearch} placeholder="Buscar por número, cliente ou pagamento…" />
      <section className="panel overflow-hidden">
        {sales.length === 0 ? (
          <Empty title="Nenhuma venda registrada" text="Toque em “Nova venda” para registrar a primeira venda da loja."
            action={<button type="button" className="btn-primary mt-2" onClick={() => setShowForm(true)}><Plus size={17} /> Nova venda</button>} />
        ) : (
          <ul className="divide-y divide-[rgba(28,39,64,.6)]">
            {sales.map((v) => {
              const items = (data.saleItems ?? []).filter((i) => n(i.sale_id) === n(v.id));
              const received = (data.payments ?? [])
                .filter((p) => s(p.kind) === "sale" && n(p.ref_id) === n(v.id) && n(p.reversed) === 0)
                .reduce((sum, p) => sum + n(p.amount_cents), 0);
              return (
                <li key={n(v.id)} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold">Venda #{n(v.id)} — {s(v.customer_name) || "Cliente não informado"}</p>
                      <p className="mt-0.5 text-sm text-[var(--dim)]">
                        {items.map((i) => `${n(i.quantity)}x ${s(i.description)}`).join(", ")}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--dim)]">
                        {fmtDateTime(n(v.sold_at))} · {PAYMENT_LABELS[s(v.payment_method)] ?? s(v.payment_method)}
                        {received > 0 && received < n(v.total_cents) ? ` · recebido ${brl(received)}` : ""}
                        {s(v.cancel_reason) ? ` · cancelamento: ${s(v.cancel_reason)}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <strong className="tnum text-lg">{brl(n(v.total_cents))}</strong>
                      <StatusChip status={s(v.status)} />
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" className="btn-ghost !min-h-9 text-sm" onClick={() => setReceipt(v)}>
                      <Receipt size={15} /> Comprovante
                    </button>
                    {s(v.status) !== "cancelada" && user.role !== "vendedor" && (
                      <button type="button" className="btn-danger !min-h-9 text-sm" onClick={() => setCancelling(v)}>
                        <XCircle size={15} /> Cancelar venda
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {showForm && <SaleForm {...props} onClose={() => setShowForm(false)} />}
      {receipt && <SaleReceipt data={data} sale={receipt} onClose={() => setReceipt(null)} />}
      {cancelling && (
        <Modal title={`Cancelar venda #${n(cancelling.id)}`} onClose={() => setCancelling(null)}>
          <p className="text-sm text-[#c4cede]">
            O estoque será devolvido e os recebimentos estornados. A venda continuará no histórico como cancelada.
          </p>
          <div className="mt-4">
            <Field label="Motivo do cancelamento">
              <input className="input" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Ex.: cliente desistiu" aria-label="Motivo do cancelamento" />
            </Field>
          </div>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" className="btn-ghost" onClick={() => setCancelling(null)}>Voltar</button>
            <button type="button" className="btn-danger" disabled={cancel.isPending}
              onClick={() => cancel.mutate({ id: n(cancelling.id), reason: cancelReason })}>
              Confirmar cancelamento
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

const PIECE_SUGGESTIONS = [
  "Short", "Camisa", "Camiseta", "Calçado", "Tênis", "Calça", "Bermuda",
  "Boné", "Moletom", "Vestido", "Saia", "Jaqueta", "Regata", "Conjunto",
];

function SaleForm({ data, token, onClose }: ViewProps & { onClose: () => void }) {
  const notify = useNotify();
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [customerWhatsapp, setCustomerWhatsapp] = useState("");
  const [customerCpf, setCustomerCpf] = useState("");
  const [customerNeighborhood, setCustomerNeighborhood] = useState("");
  const [customerStreet, setCustomerStreet] = useState("");
  const [customerHouseNumber, setCustomerHouseNumber] = useState("");
  const [method, setMethod] = useState<"dinheiro" | "pix" | "debito" | "credito" | "parcelado" | "posterior">("pix");
  const [discount, setDiscount] = useState(0);
  const [notes, setNotes] = useState("");
  const [installments, setInstallments] = useState(3);
  const [dueDate, setDueDate] = useState(addDays(todayStr(), 30));
  const [downPayment, setDownPayment] = useState(0);
  // Peças escritas livremente pelo vendedor (short, camisa, calçado...),
  // sem precisar selecionar produto do estoque.
  const [items, setItems] = useState<SaleItemDraft[]>([
    { productId: null, variantId: null, description: "", size: "", color: "", quantity: 1, unitPriceCents: 0, unitCostCents: 0 },
  ]);

  const isFiado = method === "posterior";
  const needsCustomerInfo = isFiado || method === "parcelado";

  const create = useAction(
    () => api.createSale({
      token, customerId, customerName,
      customerCpf, customerNeighborhood, customerStreet, customerHouseNumber, customerWhatsapp,
      paymentMethod: method, discountCents: discount, notes,
      installmentsCount: Math.max(1, installments), firstDueDate: dueDate, downPaymentCents: downPayment,
      items: items
        .filter((i) => i.description.trim())
        .map((i) => ({ ...i, description: i.description.trim(), quantity: Math.max(1, i.quantity) })),
    }),
    isFiado ? "Venda fiada registrada. Ela já está na lista de fiado como pendente." : "Venda registrada com sucesso.",
    () => onClose(),
  );

  const filledItems = items.filter((i) => i.description.trim());
  const subtotal = items.reduce((sum, i) => sum + Math.max(1, i.quantity) * i.unitPriceCents, 0);
  const total = Math.max(0, subtotal - discount);

  function pickCustomer(id: number | null) {
    setCustomerId(id);
    const customer = (data.customers ?? []).find((c) => n(c.id) === id);
    if (customer) {
      setCustomerName(s(customer.name));
      setCustomerWhatsapp(s(customer.whatsapp) || s(customer.phone));
      setCustomerCpf(s(customer.cpf));
      setCustomerNeighborhood(s(customer.neighborhood));
      setCustomerStreet(s(customer.street));
      setCustomerHouseNumber(s(customer.house_number));
    }
  }

  function updateItem(index: number, patch: Partial<SaleItemDraft>) {
    setItems((prev) => prev.map((x, i) => (i === index ? { ...x, ...patch } : x)));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (filledItems.length === 0) {
      notify("Escreva o que foi vendido (ex.: short, camisa, calçado).", "error");
      return;
    }
    if (items.some((i) => !i.description.trim() && i.unitPriceCents > 0)) {
      notify("Há uma peça com valor mas sem descrição. Escreva o que foi vendido ou apague o valor.", "error");
      return;
    }
    const semValor = filledItems.find((i) => i.unitPriceCents <= 0);
    if (semValor) {
      notify(`Informe o valor da peça "${semValor.description.trim()}".`, "error");
      return;
    }
    if (discount > subtotal) {
      notify("O desconto não pode ser maior que o valor das peças.", "error");
      return;
    }
    if (needsCustomerInfo && customerName.trim().length < 2) {
      notify(isFiado
        ? "Para vender fiado, informe o nome do cliente nas informações abaixo."
        : "Para vender parcelado, informe o nome do cliente nas informações abaixo.", "error");
      return;
    }
    if (needsCustomerInfo && !dueDate) {
      notify("Informe a data de vencimento.", "error");
      return;
    }
    if (method === "parcelado" && downPayment > total) {
      notify("A entrada não pode ser maior que o total da venda.", "error");
      return;
    }
    create.mutate(undefined as never);
  }

  const customerInfoFields = (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Cliente já cadastrado (opcional)">
        <select className="input" aria-label="Cliente já cadastrado" value={customerId ?? ""}
          onChange={(e) => pickCustomer(e.target.value ? Number(e.target.value) : null)}>
          <option value="">Novo cliente (preencher abaixo)</option>
          {(data.customers ?? []).map((c) => <option key={n(c.id)} value={n(c.id)}>{s(c.name)}</option>)}
        </select>
      </Field>
      <Field label="Nome do cliente *">
        <input className="input" value={customerName}
          onChange={(e) => setCustomerName(e.target.value)} placeholder="Nome completo" aria-label="Nome do cliente" />
      </Field>
      <Field label="WhatsApp (com DDD)">
        <input className="input" value={customerWhatsapp}
          onChange={(e) => setCustomerWhatsapp(e.target.value)} placeholder="(86) 99999-9999"
          aria-label="WhatsApp do cliente" inputMode="tel" />
      </Field>
      <Field label="CPF">
        <input className="input" value={customerCpf}
          onChange={(e) => setCustomerCpf(e.target.value)} placeholder="000.000.000-00"
          aria-label="CPF do cliente" inputMode="numeric" />
      </Field>
      <Field label="Bairro">
        <input className="input" value={customerNeighborhood}
          onChange={(e) => setCustomerNeighborhood(e.target.value)} aria-label="Bairro do cliente" />
      </Field>
      <Field label="Rua">
        <input className="input" value={customerStreet}
          onChange={(e) => setCustomerStreet(e.target.value)} aria-label="Rua do cliente" />
      </Field>
      <Field label="Número da residência">
        <input className="input" value={customerHouseNumber}
          onChange={(e) => setCustomerHouseNumber(e.target.value)} aria-label="Número da residência do cliente" />
      </Field>
    </div>
  );

  return (
    <Modal title="Nova venda" onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <p className="mb-2 text-sm font-semibold text-[#c4cede]">
            O que foi vendido? <span className="font-normal text-[var(--dim)]">Escreva a peça (ex.: short, camisa, calçado) e o valor.</span>
          </p>
          <datalist id="sd-piece-suggestions">
            {PIECE_SUGGESTIONS.map((piece) => <option key={piece} value={piece} />)}
          </datalist>
          <ul className="space-y-2">
            {items.map((item, index) => (
              <li key={index} className="rounded-xl border border-[var(--border)] bg-white/[.02] p-3">
                <div className="grid gap-2 sm:grid-cols-[1fr_90px_150px_auto] sm:items-end">
                  <Field label={index === 0 ? "Peça vendida" : ""}>
                    <input className="input" value={item.description}
                      list="sd-piece-suggestions" aria-label="Peça vendida"
                      placeholder="Ex.: Short, camisa, calçado…"
                      onChange={(e) => updateItem(index, { description: e.target.value })} />
                  </Field>
                  <Field label={index === 0 ? "Quantidade" : ""}>
                    <NumberInput value={item.quantity} ariaLabel="Quantidade" max={1000}
                      onChange={(quantity) => updateItem(index, { quantity })} />
                  </Field>
                  <Field label={index === 0 ? "Valor da peça" : ""}>
                    <MoneyInput value={item.unitPriceCents} ariaLabel="Valor da peça"
                      onChange={(cents) => updateItem(index, { unitPriceCents: cents })} />
                  </Field>
                  <button type="button" aria-label="Remover peça" className="btn-ghost !px-2.5 text-red-300 max-sm:justify-self-end"
                    disabled={items.length === 1}
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}>
                    <Trash2 size={16} />
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                  <Field label="Tamanho (opcional)">
                    <input className="input !min-h-10" value={item.size} aria-label="Tamanho"
                      placeholder="Ex.: M, 42…" onChange={(e) => updateItem(index, { size: e.target.value })} />
                  </Field>
                  <Field label="Cor (opcional)">
                    <input className="input !min-h-10" value={item.color} aria-label="Cor"
                      placeholder="Ex.: preta" onChange={(e) => updateItem(index, { color: e.target.value })} />
                  </Field>
                  <p className="tnum flex min-h-10 items-center justify-end font-bold max-sm:col-span-2">
                    {brl(Math.max(1, item.quantity) * item.unitPriceCents)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <button type="button" className="btn-ghost mt-2 text-sm"
            onClick={() => setItems((prev) => [...prev, {
              productId: null, variantId: null, description: "", size: "", color: "",
              quantity: 1, unitPriceCents: 0, unitCostCents: 0,
            }])}>
            <Plus size={15} /> Adicionar outra peça
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Forma de pagamento">
            <select className="input" aria-label="Forma de pagamento" value={method}
              onChange={(e) => setMethod(e.target.value as typeof method)}>
              <option value="dinheiro">Dinheiro</option>
              <option value="pix">Pix</option>
              <option value="debito">Cartão de débito</option>
              <option value="credito">Cartão de crédito</option>
              <option value="parcelado">Parcelado (crediário da loja)</option>
              <option value="posterior">Fiado — pagar depois</option>
            </select>
          </Field>
          <Field label="Desconto">
            <MoneyInput value={discount} onChange={setDiscount} ariaLabel="Desconto" />
          </Field>
        </div>

        {!needsCustomerInfo && (
          <Field label="Nome do cliente (opcional)">
            <input className="input" value={customerName}
              onChange={(e) => setCustomerName(e.target.value)} placeholder="Nome do cliente" aria-label="Nome do cliente" />
          </Field>
        )}

        {isFiado && (
          <section className="space-y-3 rounded-xl border border-amber-500/40 bg-amber-500/[.06] p-3">
            <p className="font-display font-bold text-amber-300">Informações do cliente (fiado)</p>
            {customerInfoFields}
            <Field label="Data de vencimento do fiado">
              <input className="input" type="date" value={dueDate} aria-label="Data de vencimento do fiado"
                onChange={(e) => setDueDate(e.target.value)} />
            </Field>
            <p className="text-sm text-[var(--dim)]">
              A compra entra na lista de fiado como pendente. Com o WhatsApp preenchido, dá para enviar o lembrete de cobrança direto da tela de Fiado.
            </p>
          </section>
        )}

        {method === "parcelado" && (
          <section className="space-y-3 rounded-xl border border-[rgba(10,132,255,.35)] bg-[rgba(10,132,255,.06)] p-3">
            <p className="font-display font-bold text-[var(--accent2)]">Informações do cliente (parcelado)</p>
            {customerInfoFields}
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Número de parcelas">
                <NumberInput value={installments} ariaLabel="Número de parcelas" max={24}
                  onChange={setInstallments} />
              </Field>
              <Field label="Vencimento da 1ª parcela">
                <input className="input" type="date" value={dueDate} aria-label="Vencimento da primeira parcela"
                  onChange={(e) => setDueDate(e.target.value)} />
              </Field>
              <Field label="Entrada (se houver)">
                <MoneyInput value={downPayment} onChange={setDownPayment} ariaLabel="Entrada" />
              </Field>
            </div>
            <p className="text-sm text-[var(--dim)]">
              {Math.max(1, installments)}x de <strong className="tnum text-white">{brl(Math.ceil(Math.max(0, total - downPayment) / Math.max(1, installments)))}</strong>
              {downPayment > 0 ? <> + entrada de <strong className="tnum text-white">{brl(downPayment)}</strong></> : null}
            </p>
          </section>
        )}

        <Field label="Observações">
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} aria-label="Observações" />
        </Field>

        <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-white/[.02] px-4 py-3">
          <span className="text-sm text-[var(--dim)]">Subtotal {brl(subtotal)}{discount > 0 ? ` − desconto ${brl(discount)}` : ""}</span>
          <strong className="font-display tnum text-xl">Total {brl(total)}</strong>
        </div>
        <FormActions onCancel={onClose} submitLabel={isFiado ? "Registrar venda fiada" : "Confirmar venda"} busy={create.isPending} />
      </form>
    </Modal>
  );
}
export function PayModal({ title, remaining, onClose, onPay, busy }: {
  title: string; remaining: number; onClose: () => void;
  onPay: (amountCents: number, method: "dinheiro" | "pix" | "debito" | "credito") => void; busy?: boolean;
}) {
  const [amount, setAmount] = useState(remaining);
  const [method, setMethod] = useState<"dinheiro" | "pix" | "debito" | "credito">("pix");
  const notify = useNotify();
  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-sm text-[var(--dim)]">Saldo em aberto: <strong className="tnum text-white">{brl(remaining)}</strong>.
        Informe o valor recebido — pode ser o total ou um pagamento parcial.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Valor recebido">
          <MoneyInput value={amount} onChange={setAmount} ariaLabel="Valor recebido" />
        </Field>
        <Field label="Forma de pagamento">
          <select className="input" aria-label="Forma de pagamento" value={method}
            onChange={(e) => setMethod(e.target.value as typeof method)}>
            <option value="pix">Pix</option>
            <option value="dinheiro">Dinheiro</option>
            <option value="debito">Cartão de débito</option>
            <option value="credito">Cartão de crédito</option>
          </select>
        </Field>
      </div>
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" className="btn-ghost" onClick={onClose}>Voltar</button>
        <button type="button" className="btn-success" disabled={busy}
          onClick={() => {
            if (amount <= 0) { notify("Informe um valor maior que zero.", "error"); return; }
            onPay(Math.min(amount, remaining), method);
          }}>
          <BadgeCheck size={17} /> Confirmar recebimento
        </button>
      </div>
    </Modal>
  );
}

export function debtWhatsMessage(debt: Row): string {
  const remaining = n(debt.total_cents) - n(debt.paid_cents);
  const overdue = isOverdue(s(debt.due_date));
  return overdue
    ? `Olá, ${firstName(s(debt.customer_name))}! Tudo bem? Passando para lembrar da sua compra na SD STORED (${s(debt.items_text)}) no valor de ${brl(remaining)}, que venceu em ${fmtDate(s(debt.due_date))}. Consegue acertar hoje? Qualquer dúvida estou à disposição!`
    : `Olá, ${firstName(s(debt.customer_name))}! Tudo bem? Passando para lembrar da sua compra na loja (${s(debt.items_text)}) no valor de ${brl(remaining)}, com vencimento em ${fmtDate(s(debt.due_date))}. Qualquer dúvida estou à disposição!`;
}

export function Debts(props: ViewProps) {
  const { data, token } = props;
  const [tab, setTab] = useState<"pendente" | "parcial" | "pago">("pendente");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [paying, setPaying] = useState<Row | null>(null);

  const pay = useAction(
    (args: { id: number; amountCents: number; method: "dinheiro" | "pix" | "debito" | "credito" }) =>
      api.payDebt({ token, ...args }),
    "Recebimento registrado.",
    () => setPaying(null),
  );

  const debts = (data.debts ?? []).filter((d) => s(d.status) === tab)
    .filter((d) => !search || `${s(d.customer_name)} ${s(d.items_text)} ${s(d.cpf)}`.toLowerCase().includes(search.toLowerCase()));
  const openTotal = (data.debts ?? [])
    .filter((d) => ["pendente", "parcial"].includes(s(d.status)))
    .reduce((sum, d) => sum + (n(d.total_cents) - n(d.paid_cents)), 0);
  const counts = {
    pendente: (data.debts ?? []).filter((d) => s(d.status) === "pendente").length,
    parcial: (data.debts ?? []).filter((d) => s(d.status) === "parcial").length,
    pago: (data.debts ?? []).filter((d) => s(d.status) === "pago").length,
  };

  return (
    <div className="fade-up space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">Fiado — pagar depois</h1>
          <p className="text-sm text-[var(--dim)]">
            Total em aberto: <strong className="tnum text-amber-300">{brl(openTotal)}</strong>
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={() => { setEditing(null); setShowForm(true); }}>
          <Plus size={18} /> Nova compra fiada
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Tabs tabs={[
          { key: "pendente", label: `Pendentes (${counts.pendente})` },
          { key: "parcial", label: `Pagamentos parciais (${counts.parcial})` },
          { key: "pago", label: `Pagos (${counts.pago})` },
        ]} active={tab} onChange={setTab} />
        <SearchInput value={search} onChange={setSearch} placeholder="Buscar cliente, peça ou CPF…" />
      </div>

      <section className="panel overflow-hidden">
        {debts.length === 0 ? (
          <Empty
            title={tab === "pago" ? "Nenhuma compra quitada ainda" : "Nada por aqui"}
            text={tab === "pendente"
              ? "Quando um cliente retirar peças para pagar depois, registre aqui para controlar o vencimento e enviar o lembrete."
              : "Os registros desta aba aparecem aqui automaticamente."}
            action={tab === "pendente"
              ? <button type="button" className="btn-primary mt-2" onClick={() => setShowForm(true)}><Plus size={17} /> Nova compra fiada</button>
              : undefined}
          />
        ) : (
          <ul className="divide-y divide-[rgba(28,39,64,.6)]">
            {debts.map((d) => {
              const remaining = n(d.total_cents) - n(d.paid_cents);
              const overdue = remaining > 0 && isOverdue(s(d.due_date));
              const phone = s(d.whatsapp);
              const history = (data.payments ?? []).filter((p) => s(p.kind) === "debt" && n(p.ref_id) === n(d.id));
              return (
                <li key={n(d.id)} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold">{s(d.customer_name)}</p>
                      <p className="mt-0.5 text-sm text-[#c4cede]">{s(d.items_text)}</p>
                      <p className="mt-0.5 text-xs text-[var(--dim)]">
                        Compra em {fmtDate(s(d.purchase_date))} · vencimento {fmtDate(s(d.due_date))}
                        {s(d.neighborhood) ? ` · ${s(d.neighborhood)}` : ""}
                        {s(d.street) ? `, ${s(d.street)}${s(d.house_number) ? `, ${s(d.house_number)}` : ""}` : ""}
                      </p>
                      {history.length > 0 && (
                        <p className="mt-1 text-xs text-[var(--dim)]">
                          Recebimentos: {history.map((p) => `${brl(n(p.amount_cents))} em ${fmtDate(dateStrOf(n(p.paid_at)))} (${s(p.created_by)})`).join(" · ")}
                        </p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className="tnum text-lg font-extrabold">{brl(remaining > 0 ? remaining : n(d.total_cents))}</p>
                      <p className="text-xs text-[var(--dim)]">
                        {remaining > 0 ? `de ${brl(n(d.total_cents))}${n(d.paid_cents) > 0 ? ` · pago ${brl(n(d.paid_cents))}` : ""}` : "quitado"}
                      </p>
                      <StatusChip status={overdue ? "vencido" : s(d.status)} />
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {remaining > 0 && (
                      <>
                        <button type="button" className="btn-success !min-h-10 text-sm" onClick={() => setPaying(d)}>
                          <BadgeCheck size={16} /> Pago
                        </button>
                        <button type="button" className="btn-ghost !min-h-10 text-sm" onClick={() => { setEditing(d); setShowForm(true); }}>
                          Editar
                        </button>
                      </>
                    )}
                    {phone && remaining > 0 && (
                      <a className="btn-whats !min-h-10 text-sm" href={whatsLink(phone, debtWhatsMessage(d))}
                        target="_blank" rel="noreferrer">
                        <MessageCircle size={16} /> Enviar lembrete pelo WhatsApp
                      </a>
                    )}
                    {phone && remaining <= 0 && (
                      <a className="btn-whats !min-h-10 text-sm" target="_blank" rel="noreferrer"
                        href={whatsLink(phone, `Olá, ${firstName(s(d.customer_name))}! Pagamento confirmado na SD STORED referente a (${s(d.items_text)}), no valor de ${brl(n(d.total_cents))}. Muito obrigado pela preferência!`)}>
                        <MessageCircle size={16} /> Confirmar pagamento no WhatsApp
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {showForm && <DebtForm {...props} editing={editing} onClose={() => setShowForm(false)} />}
      {paying && (
        <PayModal title={`Receber de ${s(paying.customer_name)}`}
          remaining={n(paying.total_cents) - n(paying.paid_cents)}
          onClose={() => setPaying(null)} busy={pay.isPending}
          onPay={(amountCents, method) => pay.mutate({ id: n(paying.id), amountCents, method })} />
      )}
    </div>
  );
}

function DebtForm({ data, token, editing, onClose }: ViewProps & { editing: Row | null; onClose: () => void }) {
  const notify = useNotify();
  const initialItems = (): { description: string; quantity: number; unitPriceCents: number }[] => {
    if (!editing) return [{ description: "", quantity: 1, unitPriceCents: 0 }];
    try {
      const parsed = JSON.parse(s(editing.items_json)) as { description: string; quantity: number; unitPriceCents: number }[];
      return parsed.length ? parsed : [{ description: s(editing.items_text), quantity: 1, unitPriceCents: n(editing.total_cents) }];
    } catch {
      return [{ description: s(editing.items_text), quantity: 1, unitPriceCents: n(editing.total_cents) }];
    }
  };
  const [customerId, setCustomerId] = useState<number | null>(editing?.customer_id ? n(editing.customer_id) : null);
  const [name, setName] = useState(editing ? s(editing.customer_name) : "");
  const [cpf, setCpf] = useState(editing ? s(editing.cpf) : "");
  const [neighborhood, setNeighborhood] = useState(editing ? s(editing.neighborhood) : "");
  const [street, setStreet] = useState(editing ? s(editing.street) : "");
  const [houseNumber, setHouseNumber] = useState(editing ? s(editing.house_number) : "");
  const [whatsapp, setWhatsapp] = useState(editing ? s(editing.whatsapp) : "");
  const [items, setItems] = useState(initialItems);
  const [purchaseDate, setPurchaseDate] = useState(editing ? s(editing.purchase_date) : todayStr());
  const [dueDate, setDueDate] = useState(editing ? s(editing.due_date) : addDays(todayStr(), 30));
  const [notes, setNotes] = useState(editing ? s(editing.notes) : "");

  const save = useAction(
    () => api.saveDebt({
      token, id: editing ? n(editing.id) : null, customerId, customerName: name, cpf, neighborhood,
      street, houseNumber, whatsapp,
      items: items.filter((i) => i.description.trim()).map((i) => ({ ...i, quantity: Math.max(1, i.quantity) })),
      purchaseDate, dueDate, notes,
    }),
    editing ? "Compra fiada atualizada." : "Compra fiada registrada como pendente.",
    () => onClose(),
  );
  const total = items.reduce((sum, i) => sum + i.quantity * i.unitPriceCents, 0);

  function pickCustomer(id: number | null) {
    setCustomerId(id);
    const customer = (data.customers ?? []).find((c) => n(c.id) === id);
    if (customer) {
      setName(s(customer.name)); setCpf(s(customer.cpf)); setNeighborhood(s(customer.neighborhood));
      setStreet(s(customer.street)); setHouseNumber(s(customer.house_number));
      setWhatsapp(s(customer.whatsapp) || s(customer.phone));
    }
  }

  return (
    <Modal title={editing ? "Editar compra fiada" : "Nova compra fiada"} onClose={onClose} wide>
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        if (name.trim().length < 2) { notify("Informe o nome do cliente.", "error"); return; }
        if (items.every((i) => !i.description.trim() || i.unitPriceCents <= 0)) {
          notify("Descreva as peças retiradas e o valor de cada uma.", "error"); return;
        }
        save.mutate(undefined as never);
      }}>
        <Field label="Cliente já cadastrado">
          <select className="input" aria-label="Cliente já cadastrado" value={customerId ?? ""}
            onChange={(e) => pickCustomer(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Novo cliente (preencher abaixo)</option>
            {(data.customers ?? []).map((c) => <option key={n(c.id)} value={n(c.id)}>{s(c.name)}</option>)}
          </select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome do cliente *">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nome do cliente" placeholder="Nome completo" />
          </Field>
          <Field label="WhatsApp (com DDD)">
            <input className="input" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} aria-label="WhatsApp" placeholder="(86) 99999-9999" inputMode="tel" />
          </Field>
          <Field label="CPF">
            <input className="input" value={cpf} onChange={(e) => setCpf(e.target.value)} aria-label="CPF" placeholder="000.000.000-00" inputMode="numeric" />
          </Field>
          <Field label="Bairro">
            <input className="input" value={neighborhood} onChange={(e) => setNeighborhood(e.target.value)} aria-label="Bairro" />
          </Field>
          <Field label="Rua">
            <input className="input" value={street} onChange={(e) => setStreet(e.target.value)} aria-label="Rua" />
          </Field>
          <Field label="Número da residência">
            <input className="input" value={houseNumber} onChange={(e) => setHouseNumber(e.target.value)} aria-label="Número da residência" />
          </Field>
        </div>

        <div>
          <p className="mb-2 text-sm font-semibold text-[#c4cede]">Peças retiradas (escreva manualmente)</p>
          <ul className="space-y-2">
            {items.map((item, index) => (
              <li key={index} className="grid grid-cols-[1fr_76px_130px_auto] items-end gap-2 max-sm:grid-cols-[1fr_64px]">
                <Field label={index === 0 ? "Descrição da peça" : ""}>
                  <input className="input" value={item.description} aria-label="Descrição da peça"
                    placeholder="Ex.: Calça jeans azul 42"
                    onChange={(e) => setItems((prev) => prev.map((x, i) => i === index ? { ...x, description: e.target.value } : x))} />
                </Field>
                <Field label={index === 0 ? "Qtd." : ""}>
                  <NumberInput value={item.quantity} ariaLabel="Quantidade" max={1000}
                    onChange={(quantity) => setItems((prev) => prev.map((x, i) => i === index ? { ...x, quantity } : x))} />
                </Field>
                <div className="max-sm:col-span-1">
                  <Field label={index === 0 ? "Valor da peça" : ""}>
                    <MoneyInput value={item.unitPriceCents} ariaLabel="Valor da peça"
                      onChange={(cents) => setItems((prev) => prev.map((x, i) => i === index ? { ...x, unitPriceCents: cents } : x))} />
                  </Field>
                </div>
                <button type="button" aria-label="Remover peça" className="btn-ghost !px-2.5 text-red-300"
                  onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}>
                  <Trash2 size={16} />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="btn-ghost mt-2 text-sm"
            onClick={() => setItems((prev) => [...prev, { description: "", quantity: 1, unitPriceCents: 0 }])}>
            <Plus size={15} /> Adicionar outra peça
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Data da compra">
            <input className="input" type="date" value={purchaseDate} aria-label="Data da compra" onChange={(e) => setPurchaseDate(e.target.value)} />
          </Field>
          <Field label="Data de vencimento">
            <input className="input" type="date" value={dueDate} aria-label="Data de vencimento" onChange={(e) => setDueDate(e.target.value)} />
          </Field>
        </div>
        <Field label="Observações">
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} aria-label="Observações" />
        </Field>
        <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-white/[.02] px-4 py-3">
          <span className="text-sm text-[var(--dim)]">Valor total devido</span>
          <strong className="font-display tnum text-xl">{brl(total)}</strong>
        </div>
        <FormActions onCancel={onClose} submitLabel={editing ? "Salvar alterações" : "Registrar como pendente"} busy={save.isPending} />
      </form>
    </Modal>
  );
}

export function Installments(props: ViewProps) {
  const { data, token } = props;
  const [tab, setTab] = useState<"abertas" | "vencidas" | "pagas">("abertas");
  const [search, setSearch] = useState("");
  const [paying, setPaying] = useState<Row | null>(null);
  const pay = useAction(
    (args: { id: number; amountCents: number; method: "dinheiro" | "pix" | "debito" | "credito" }) =>
      api.payInstallment({ token, ...args }),
    "Recebimento da parcela registrado.",
    () => setPaying(null),
  );

  const all = data.installments ?? [];
  const filtered = all.filter((i) => {
    const remaining = n(i.amount_cents) - n(i.paid_cents);
    if (tab === "pagas") return remaining <= 0;
    if (tab === "vencidas") return remaining > 0 && isOverdue(s(i.due_date));
    return remaining > 0;
  }).filter((i) => !search || s(i.customer_name).toLowerCase().includes(search.toLowerCase()));

  // Resumo por compra parcelada
  const groups = useMemo(() => {
    const map = new Map<number, Row[]>();
    for (const i of all) {
      const key = n(i.sale_id);
      map.set(key, [...(map.get(key) ?? []), i]);
    }
    return [...map.entries()].map(([saleId, rows]) => {
      const total = rows.reduce((sum, r) => sum + n(r.amount_cents), 0);
      const paid = rows.reduce((sum, r) => sum + n(r.paid_cents), 0);
      const paidCount = rows.filter((r) => n(r.paid_cents) >= n(r.amount_cents)).length;
      return { saleId, name: s(rows[0]?.customer_name), total, paid, remaining: total - paid, paidCount, count: rows.length };
    }).filter((g) => g.remaining > 0);
  }, [all]);

  const phoneOf = (customerId: unknown) => {
    const c = (data.customers ?? []).find((x) => n(x.id) === n(customerId));
    return c ? s(c.whatsapp) || s(c.phone) : "";
  };

  return (
    <div className="fade-up space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold">Parcelamentos</h1>
        <p className="text-sm text-[var(--dim)]">Compras parceladas no crediário da loja, parcela por parcela.</p>
      </div>

      {groups.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((g) => (
            <section key={g.saleId} className="panel p-4">
              <p className="font-bold">{g.name || "Cliente"}</p>
              <p className="text-xs text-[var(--dim)]">Compra #{g.saleId} · {g.count} parcelas</p>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/[.06]">
                <div className="h-full bg-gradient-to-r from-[#0a84ff] to-[#22d3ee]"
                  style={{ width: `${g.total > 0 ? (g.paid / g.total) * 100 : 0}%` }} />
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                <div><dt className="text-xs text-[var(--dim)]">Total da compra</dt><dd className="tnum font-bold">{brl(g.total)}</dd></div>
                <div><dt className="text-xs text-[var(--dim)]">Total pago</dt><dd className="tnum font-bold text-emerald-300">{brl(g.paid)}</dd></div>
                <div><dt className="text-xs text-[var(--dim)]">Saldo restante</dt><dd className="tnum font-bold text-amber-300">{brl(g.remaining)}</dd></div>
                <div><dt className="text-xs text-[var(--dim)]">Parcelas</dt><dd className="font-bold">{g.paidCount} pagas · {g.count - g.paidCount} pendentes</dd></div>
              </dl>
            </section>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Tabs tabs={[
          { key: "abertas", label: "Em aberto" },
          { key: "vencidas", label: "Vencidas" },
          { key: "pagas", label: "Pagas" },
        ]} active={tab} onChange={setTab} />
        <SearchInput value={search} onChange={setSearch} placeholder="Buscar cliente…" />
      </div>

      <section className="panel overflow-hidden">
        {filtered.length === 0 ? (
          <Empty title="Nenhuma parcela aqui"
            text="Vendas parceladas são criadas na tela de Vendas, escolhendo a forma de pagamento “Parcelado”." />
        ) : (
          <ul className="divide-y divide-[rgba(28,39,64,.6)]">
            {filtered.map((i) => {
              const remaining = n(i.amount_cents) - n(i.paid_cents);
              const overdue = remaining > 0 && isOverdue(s(i.due_date));
              const phone = phoneOf(i.customer_id);
              return (
                <li key={n(i.id)} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="font-bold">{s(i.customer_name) || "Cliente"} — parcela {n(i.number)}/{n(i.total_count)}</p>
                    <p className="text-xs text-[var(--dim)]">
                      Vencimento {fmtDate(s(i.due_date))} · {s(i.description)}
                      {n(i.paid_cents) > 0 && remaining > 0 ? ` · pago ${brl(n(i.paid_cents))} de ${brl(n(i.amount_cents))}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <strong className="tnum">{brl(remaining > 0 ? remaining : n(i.amount_cents))}</strong>
                    <StatusChip status={remaining <= 0 ? "pago" : overdue ? "vencido" : n(i.paid_cents) > 0 ? "parcial" : "pendente"} />
                    {remaining > 0 && (
                      <button type="button" className="btn-success !min-h-9 text-sm" onClick={() => setPaying(i)}>
                        <BadgeCheck size={15} /> Receber
                      </button>
                    )}
                    {phone && remaining > 0 && (
                      <a className="btn-whats !min-h-9 text-sm" target="_blank" rel="noreferrer"
                        href={whatsLink(phone, `Olá, ${firstName(s(i.customer_name))}! Tudo bem? Passando para lembrar da parcela ${n(i.number)}/${n(i.total_count)} da sua compra na SD STORED, no valor de ${brl(remaining)}, com vencimento em ${fmtDate(s(i.due_date))}. Qualquer dúvida estou à disposição!`)}>
                        <MessageCircle size={15} /> Lembrar
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {paying && (
        <PayModal title={`Parcela ${n(paying.number)}/${n(paying.total_count)} — ${s(paying.customer_name)}`}
          remaining={n(paying.amount_cents) - n(paying.paid_cents)}
          onClose={() => setPaying(null)} busy={pay.isPending}
          onPay={(amountCents, method) => pay.mutate({ id: n(paying.id), amountCents, method })} />
      )}
      <span className="hidden"><Banknote /><Boxes /><CalendarClock /><CreditCard /><HandCoins /><Users /><Wallet /></span>
    </div>
  );
}
