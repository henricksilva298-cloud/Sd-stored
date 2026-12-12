// Utilidades da SD STORED: dinheiro em centavos, datas e WhatsApp.
export type Row = Record<string, unknown>;
export type Data = Record<string, Row[]>;

export const n = (v: unknown): number => (typeof v === "number" ? v : Number(v ?? 0) || 0);
export const s = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));

export const brl = (cents: number): string =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Converte texto digitado ("1.234,56", "250", "89.90") em centavos. */
export function parseMoney(text: string): number {
  const clean = text.replace(/[^\d.,]/g, "");
  if (!clean) return 0;
  let normalized = clean;
  if (clean.includes(",")) normalized = clean.replace(/\./g, "").replace(",", ".");
  const value = Number(normalized);
  return Number.isFinite(value) ? Math.round(value * 100) : 0;
}
export const moneyText = (cents: number): string =>
  cents ? (cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "";

export const todayStr = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const dateStrOf = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const fmtDate = (value: string): string => {
  if (!value) return "—";
  const [y = "", m = "", d = ""] = value.split("-");
  return `${d}/${m}/${y}`;
};
export const fmtDateTime = (ms: number): string =>
  new Date(ms).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const fmtTime = (ms: number): string =>
  new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
export const addDays = (date: string, days: number): string => {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  return dateStrOf(d.getTime());
};
export const monthStart = (date: string): string => `${date.slice(0, 7)}-01`;
export const monthEnd = (date: string): string => {
  const d = new Date(`${date.slice(0, 7)}-01T12:00:00`);
  d.setMonth(d.getMonth() + 1);
  d.setDate(0);
  return dateStrOf(d.getTime());
};
export const isOverdue = (dueDate: string): boolean => Boolean(dueDate) && dueDate < todayStr();

export function normalizeWhats(phone: string): string {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  return digits;
}
export function whatsLink(phone: string, message: string): string {
  const digits = normalizeWhats(phone);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
export const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? name;

export const PAYMENT_LABELS: Record<string, string> = {
  dinheiro: "Dinheiro", pix: "Pix", debito: "Cartão de débito", credito: "Cartão de crédito",
  parcelado: "Parcelado", posterior: "Fiado (pagar depois)", cartao: "Cartão",
};
export const EXPENSE_CATEGORIES = [
  "Aluguel", "Energia", "Água", "Internet", "Funcionários", "Compras de mercadorias",
  "Transporte", "Manutenção", "Marketing", "Outras despesas",
];
export const SIZES = ["PP", "P", "M", "G", "GG", "XG", "36", "38", "40", "42", "44", "46", "Único"];

export interface Period { from: string; to: string; label: string }
export function periodRange(kind: string, customFrom: string, customTo: string): Period {
  const today = todayStr();
  switch (kind) {
    case "hoje": return { from: today, to: today, label: "Hoje" };
    case "ontem": { const y = addDays(today, -1); return { from: y, to: y, label: "Ontem" }; }
    case "7d": return { from: addDays(today, -6), to: today, label: "Últimos 7 dias" };
    case "30d": return { from: addDays(today, -29), to: today, label: "Últimos 30 dias" };
    case "mes": return { from: monthStart(today), to: monthEnd(today), label: "Mês atual" };
    case "mesAnterior": {
      const prev = addDays(monthStart(today), -1);
      return { from: monthStart(prev), to: monthEnd(prev), label: "Mês anterior" };
    }
    default: return { from: customFrom || today, to: customTo || today, label: "Período personalizado" };
  }
}

export interface FinanceStats {
  revenue: number; received: number; receivable: number;
  expensesPaid: number; expensesPending: number; cogs: number;
  grossProfit: number; netProfit: number; margin: number;
  salesCount: number; itemsSold: number;
}

/** Cálculos financeiros do período. Faturamento ≠ recebido ≠ lucro. */
export function financeStats(data: Data, period: Period): FinanceStats {
  const inPeriod = (date: string) => date >= period.from && date <= period.to;
  const sales = (data.sales ?? []).filter((v) => s(v.status) !== "cancelada" && inPeriod(dateStrOf(n(v.sold_at))));
  const revenue = sales.reduce((sum, v) => sum + n(v.total_cents), 0);
  const cogs = sales.reduce((sum, v) => sum + n(v.cost_cents), 0);
  const saleIds = new Set(sales.map((v) => n(v.id)));
  const itemsSold = (data.saleItems ?? [])
    .filter((i) => saleIds.has(n(i.sale_id)))
    .reduce((sum, i) => sum + n(i.quantity), 0);
  const received = (data.payments ?? [])
    .filter((p) => n(p.reversed) === 0 && inPeriod(dateStrOf(n(p.paid_at))))
    .reduce((sum, p) => sum + n(p.amount_cents), 0);
  const debtsOpen = (data.debts ?? []).filter((d) => ["pendente", "parcial"].includes(s(d.status)));
  const receivableDebts = debtsOpen.reduce((sum, d) => sum + (n(d.total_cents) - n(d.paid_cents)), 0);
  const receivableInst = (data.installments ?? []).reduce(
    (sum, i) => sum + Math.max(0, n(i.amount_cents) - n(i.paid_cents)), 0);
  const expenses = data.expenses ?? [];
  const expensesPaid = expenses
    .filter((e) => s(e.status) === "paga" && inPeriod(s(e.paid_date) || s(e.launched_date)))
    .reduce((sum, e) => sum + n(e.amount_cents), 0);
  const expensesPending = expenses
    .filter((e) => s(e.status) !== "paga")
    .reduce((sum, e) => sum + n(e.amount_cents), 0);
  const grossProfit = revenue - cogs;
  const netProfit = grossProfit - expensesPaid;
  return {
    revenue, received, receivable: receivableDebts + receivableInst,
    expensesPaid, expensesPending, cogs, grossProfit, netProfit,
    margin: revenue > 0 ? (netProfit / revenue) * 100 : 0,
    salesCount: sales.length, itemsSold,
  };
}

export function downloadFile(filename: string, content: string, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Salva um arquivo no aparelho: no celular abre a folha de compartilhamento
 * (Salvar em Arquivos, WhatsApp, Drive etc.); no computador baixa direto.
 * Retorna "shared" | "downloaded" | "cancelled".
 */
export async function saveFile(
  filename: string, content: Blob | string, mime = "application/octet-stream",
): Promise<"shared" | "downloaded" | "cancelled"> {
  const blob = typeof content === "string" ? new Blob([content], { type: mime }) : content;
  const file = new File([blob], filename, { type: blob.type || mime });
  const nav = navigator as Navigator & {
    canShare?: (data: { files: File[] }) => boolean;
    share?: (data: { files: File[]; title?: string }) => Promise<void>;
  };
  if (nav.canShare?.({ files: [file] }) && nav.share) {
    try {
      await nav.share({ files: [file], title: filename });
      return "shared";
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return "cancelled";
      // Sem compartilhamento disponível: cai para o download abaixo.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return "downloaded";
}

/**
 * Prepara uma foto escolhida na galeria do celular: reduz para no máximo
 * 1280px e converte para JPEG, para caber no sistema e ficar salva para
 * sempre no servidor (foto de celular costuma passar de 3 MB).
 */
export async function photoFromGallery(file: File): Promise<{ base64: string; mime: string; previewUrl: string }> {
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    bitmap = null;
  }
  let width = 0;
  let height = 0;
  let source: CanvasImageSource;
  if (bitmap) {
    width = bitmap.width;
    height = bitmap.height;
    source = bitmap;
  } else {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("formato"));
        img.src = url;
      });
      width = img.naturalWidth;
      height = img.naturalHeight;
      source = img;
    } catch {
      URL.revokeObjectURL(url);
      throw new Error("Não foi possível ler essa foto. Escolha uma foto JPG ou PNG da galeria.");
    }
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  if (!width || !height) throw new Error("Não foi possível ler essa foto. Escolha outra foto da galeria.");
  const scale = Math.min(1, 1280 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx2d = canvas.getContext("2d");
  if (!ctx2d) throw new Error("Não foi possível preparar a foto neste aparelho.");
  ctx2d.drawImage(source, 0, 0, canvas.width, canvas.height);
  bitmap?.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new Error("Não foi possível preparar a foto neste aparelho.");
  const prepared = new File([blob], "foto-produto.jpg", { type: "image/jpeg" });
  const { base64, mime } = await fileToBase64(prepared);
  return { base64, mime, previewUrl: URL.createObjectURL(blob) };
}

// ---------- PDF simples (arquivo de verdade, para salvar no celular) ----------
export interface PdfSection { title: string; rows: (string | number)[][] }

const pdfEscape = (text: string): string =>
  text
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/[^\x20-\xFF]/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");

/** Gera um PDF A4 paisagem com tabelas, sem biblioteca externa. */
export function buildPdfBlob(title: string, subtitle: string, sections: PdfSection[]): Blob {
  const pageW = 842;
  const pageH = 595;
  const margin = 36;
  const usable = pageW - margin * 2;
  const pages: string[] = [];
  let ops: string[] = [];
  let y = 0;

  const text = (x: number, yy: number, size: number, bold: boolean, value: string) => {
    ops.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${x.toFixed(1)} ${yy.toFixed(1)} Td (${pdfEscape(value)}) Tj ET`);
  };
  const newPage = (first: boolean) => {
    if (!first) pages.push(ops.join("\n"));
    ops = [];
    y = pageH - margin;
    text(margin, y, 16, true, title);
    y -= 16;
    text(margin, y, 9, false, subtitle);
    y -= 10;
    ops.push(`0.04 0.52 1 rg ${margin} ${y.toFixed(1)} ${usable} 2 re f 0 g`);
    y -= 22;
  };
  newPage(true);

  for (const section of sections) {
    const [head = [], ...body] = section.rows;
    const cols = Math.max(1, head.length);
    // Largura de cada coluna proporcional ao maior conteúdo (com teto).
    const weights = Array.from({ length: cols }, (_, i) => {
      const maxLen = Math.max(
        String(head[i] ?? "").length,
        ...body.slice(0, 200).map((row) => String(row[i] ?? "").length),
        4,
      );
      return Math.min(maxLen, 42);
    });
    const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
    const widths = weights.map((w) => (w / totalWeight) * usable);
    const fit = (value: string, width: number) => {
      const maxChars = Math.max(3, Math.floor(width / 4.3));
      return value.length > maxChars ? `${value.slice(0, maxChars - 3)}...` : value;
    };
    const drawRow = (row: (string | number)[], bold: boolean) => {
      let x = margin;
      row.forEach((cell, i) => {
        text(x + 3, y, 8, bold, fit(String(cell ?? ""), widths[i] ?? 60));
        x += widths[i] ?? 60;
      });
      y -= 13;
      ops.push(`0.85 g ${margin} ${(y + 4).toFixed(1)} ${usable} 0.5 re f 0 g`);
    };
    if (y < margin + 70) newPage(false);
    text(margin, y, 12, true, section.title);
    y -= 18;
    drawRow(head, true);
    if (body.length === 0) {
      text(margin + 3, y, 8, false, "Sem registros no período.");
      y -= 13;
    }
    for (const row of body) {
      if (y < margin + 16) {
        newPage(false);
        text(margin, y, 12, true, `${section.title} (continuação)`);
        y -= 18;
        drawRow(head, true);
      }
      drawRow(row, false);
    }
    y -= 14;
  }
  pages.push(ops.join("\n"));

  // Monta o PDF com xref em bytes latin-1 (acentos do português cabem).
  const objects: string[] = [];
  const addObject = (body: string) => { objects.push(body); return objects.length; };
  const fontId = addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const fontBoldId = addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const pageIds: number[] = [];
  for (const content of pages) {
    const streamId = addObject(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    const pageId = addObject(
      `<< /Type /Page /Parent PAGES_REF /MediaBox [0 0 ${pageW} ${pageH}] ` +
      `/Resources << /Font << /F1 ${fontId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${streamId} 0 R >>`);
    pageIds.push(pageId);
  }
  const pagesId = addObject(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`);
  const catalogId = addObject(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  for (let i = 0; i < objects.length; i++) {
    objects[i] = (objects[i] ?? "").replace("PAGES_REF", `${pagesId} 0 R`);
  }
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefAt}\n%%EOF`;
  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return new Blob([bytes], { type: "application/pdf" });
}

export function toCsv(rows: (string | number)[][]): string {
  return rows
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(";"))
    .join("\n");
}

export async function fileToBase64(file: File): Promise<{ base64: string; mime: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Não foi possível ler o arquivo."));
    reader.readAsDataURL(file);
  });
  const base64 = dataUrl.includes(",") ? dataUrl.slice(dataUrl.indexOf(",") + 1) : dataUrl;
  return { base64, mime: file.type || "image/jpeg" };
}
