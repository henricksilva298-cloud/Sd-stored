// SD STORED — sistema de gestão comercial (standalone Next.js + Supabase).
// Autenticação real no servidor (PBKDF2), sessões com expiração por
// inatividade, permissões por perfil verificadas em cada ação e trilha de
// auditoria. Dinheiro sempre em centavos (inteiro).
import { z } from "zod";
import { all, get, run, sql, type Row } from "./db";
import { blobs } from "./storage";
import { sendRecoveryEmail } from "./email";

interface ActionDef<Req, Res> {
  description?: string;
  request: z.ZodType<Req>;
  response: z.ZodType<Res>;
  handler: (args: Req) => Promise<Res>;
}
function defineAction<Req, Res>(def: ActionDef<Req, Res>): ActionDef<Req, Res> {
  return def;
}

const TERMS_VERSION = "1.0";
// E-mail que recebe o código de recuperação de senha gerado nas
// Configurações (definido pelo proprietário em 12/12/2026).
const RECOVERY_EMAIL = "henricksilva298@gmail.com";
// Conta administrativa inicial SEM senha pré-definida: no primeiro acesso,
 // a tela de login pede a criação da senha (ação setupAdmin) e depois o
 // termo de uso aparece uma única vez.
const INITIAL_ADMIN = {
  name: "Administrador",
  email: "Sd@gmail.com",
};

const now = () => Date.now();
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const num = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);


// ---------- criptografia ----------
const enc = new TextEncoder();
function b64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
function unb64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as unknown as ArrayBuffer, iterations },
    key,
    256,
  );
  return b64(new Uint8Array(bits));
}
async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, 120000);
  return `pbkdf2$120000$${b64(salt)}$${hash}`;
}
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]) || 120000;
  const computed = await pbkdf2(password, unb64(parts[2] ?? ""), iterations);
  return timingSafeEqual(computed, parts[3] ?? "");
}
async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function randomToken(): string {
  return b64(crypto.getRandomValues(new Uint8Array(32))).replace(/[+/=]/g, (c) => (c === "+" ? "-" : c === "/" ? "_" : ""));
}

// ---------- autenticação / permissões ----------
interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: string;
  mustChangePassword: boolean;
}
async function ensureInitialAdmin() {
  const existing = await get(sql`SELECT id FROM users LIMIT 1`);
  if (!existing) {
    const t = now();
    await run(sql`INSERT INTO users (name, email, pass_hash, role, active, must_change_password, created_at, updated_at)
          VALUES (${INITIAL_ADMIN.name}, ${INITIAL_ADMIN.email}, '', 'admin', 1, 1, ${t}, ${t})`,
    );
  }
}
async function requireUser(token: string, roles?: string[]): Promise<AuthUser> {
  if (!token) throw new Error("Sessão expirada. Faça login novamente.");
  const tokenHash = await sha256Hex(token);
  const session = await get(sql`SELECT * FROM sessions WHERE token_hash = ${tokenHash}`);
  if (!session) throw new Error("Sessão expirada. Faça login novamente.");
  const t = now();
  const idleLimit = 30 * 60 * 1000;
  if (num(session.expires_at) < t || t - num(session.last_seen_at) > idleLimit) {
    await run(sql`DELETE FROM sessions WHERE id = ${num(session.id)}`);
    throw new Error("Sessão encerrada por inatividade. Faça login novamente.");
  }
  const user = await get(sql`SELECT * FROM users WHERE id = ${num(session.user_id)} AND active = 1`);
  if (!user) throw new Error("Usuário inativo ou removido.");
  await run(sql`UPDATE sessions SET last_seen_at = ${t} WHERE id = ${num(session.id)}`);
  const auth: AuthUser = {
    id: num(user.id),
    name: str(user.name),
    email: str(user.email),
    role: str(user.role),
    mustChangePassword: num(user.must_change_password) === 1,
  };
  if (roles && !roles.includes(auth.role)) {
    throw new Error("Seu perfil não tem permissão para esta operação.");
  }
  return auth;
}
async function audit(user: AuthUser | null, action: string, details = "") {
  await run(sql`INSERT INTO audit_log (user_id, user_name, action, details, created_at)
        VALUES (${user?.id ?? null}, ${user?.name ?? ""}, ${action}, ${details.slice(0, 500)}, ${now()})`,
  );
}

const tokenField = z.string().min(1).max(200);
const okResponse = z.object({ ok: z.literal(true), id: z.number().optional() });
type Ok = z.infer<typeof okResponse>;
const ok = (id?: number): Ok => (id === undefined ? { ok: true } : { ok: true, id });

const cents = z.number().int().min(0).max(100_000_000_00);
const optId = z.number().int().positive().nullable().optional();
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida");
const text = (max = 300) => z.string().trim().max(max).default("");

async function adjustVariant(variantId: number, delta: number, kind: string, reason: string, userName: string, allowNegative = false) {
  const variant = await get(sql`SELECT * FROM variants WHERE id = ${variantId}`);
  if (!variant) throw new Error("Variação de estoque não encontrada.");
  const next = num(variant.quantity) + delta;
  if (next < 0 && !allowNegative) {
    throw new Error(`Estoque insuficiente (${str(variant.size)} ${str(variant.color)}: ${num(variant.quantity)} un.).`);
  }
  await run(sql`UPDATE variants SET quantity = ${next}, updated_at = ${now()} WHERE id = ${variantId}`);
  await run(sql`INSERT INTO stock_movements (product_id, variant_id, kind, quantity, reason, user_name, created_at)
        VALUES (${num(variant.product_id)}, ${variantId}, ${kind}, ${delta}, ${reason}, ${userName}, ${now()})`,
  );
}

const BACKUP_TABLES = [
  "users", "terms_acceptances", "customers", "products", "variants", "stock_movements",
  "sales", "sale_items", "debts", "installments", "payments", "expenses", "suppliers",
  "purchases", "purchase_items", "goals", "cash_sessions", "cash_movements", "exchanges",
  "notification_reads", "audit_log",
] as const;

async function buildBackupJson(): Promise<string> {
  const tables: Record<string, Row[]> = {};
  for (const table of BACKUP_TABLES) {
    tables[table] = await all(sql.raw(`SELECT * FROM ${table}`));
  }
  return JSON.stringify({ app: "SD STORED", version: 1, exportedAt: new Date().toISOString(), tables });
}
async function storeBackup(kind: string, createdBy: string): Promise<number> {
  const json = await buildBackupJson();
  const key = `backups/backup-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  await blobs.put(key, json, { contentType: "application/json" });
  const inserted = await get(sql`INSERT INTO backups (blob_key, size_bytes, kind, created_by, created_at)
        VALUES (${key}, ${json.length}, ${kind}, ${createdBy}, ${now()}) RETURNING id`,
  );
  return num(inserted?.id);
}

export const Actions = {
  login: defineAction({
    description: "Autentica um usuário da SD STORED e abre uma sessão.",
    request: z.object({
      email: z.string().trim().min(3).max(200),
      password: z.string().min(1).max(200),
      remember: z.boolean().default(false),
    }),
    response: z.object({
      token: z.string(),
      user: z.object({ id: z.number(), name: z.string(), email: z.string(), role: z.string(), mustChangePassword: z.boolean() }),
      termsAccepted: z.boolean(),
      termsVersion: z.string(),
    }),
    async handler(args) {
      await ensureInitialAdmin();
      const email = args.email.toLowerCase();
      const since = now() - 15 * 60 * 1000;
      const fails = await get(sql`SELECT COUNT(*) AS c FROM login_attempts WHERE email = ${email} AND success = 0 AND created_at > ${since}`,
      );
      if (num(fails?.c) >= 5) {
        throw new Error("Muitas tentativas de login. Aguarde 15 minutos e tente novamente.");
      }
      const user = await get(sql`SELECT * FROM users WHERE lower(email) = ${email}`);
      if (user && !str(user.pass_hash)) {
        throw new Error("Primeiro acesso: use a opção \"Primeiro acesso do administrador\" para criar sua senha.");
      }
      const valid = user && num(user.active) === 1 ? await verifyPassword(args.password, str(user.pass_hash)) : false;
      await run(sql`INSERT INTO login_attempts (email, success, created_at) VALUES (${email}, ${valid ? 1 : 0}, ${now()})`);
      if (!user || !valid) throw new Error("E-mail ou senha incorretos.");
      const token = randomToken();
      const t = now();
      const expires = t + (args.remember ? 7 * 24 : 12) * 60 * 60 * 1000;
      await run(sql`INSERT INTO sessions (user_id, token_hash, created_at, last_seen_at, expires_at)
            VALUES (${num(user.id)}, ${await sha256Hex(token)}, ${t}, ${t}, ${expires})`,
      );
      const accepted = await get(sql`SELECT id FROM terms_acceptances WHERE user_id = ${num(user.id)} ORDER BY id LIMIT 1`,
      );
      await audit({ id: num(user.id), name: str(user.name), email, role: str(user.role), mustChangePassword: false }, "login");
      return {
        token,
        user: {
          id: num(user.id),
          name: str(user.name),
          email: str(user.email),
          role: str(user.role),
          mustChangePassword: num(user.must_change_password) === 1,
        },
        termsAccepted: Boolean(accepted),
        termsVersion: TERMS_VERSION,
      };
    },
  }),

  firstAccessStatus: defineAction({
    description: "Informa se a conta administradora ainda precisa criar a senha no primeiro acesso.",
    request: z.object({ email: z.string().trim().min(3).max(200) }),
    response: z.object({ needsSetup: z.boolean() }),
    async handler(args) {
      await ensureInitialAdmin();
      if (args.email.toLowerCase() !== INITIAL_ADMIN.email.toLowerCase()) return { needsSetup: false };
      const user = await get(sql`SELECT pass_hash FROM users WHERE lower(email) = ${INITIAL_ADMIN.email.toLowerCase()}`);
      return { needsSetup: Boolean(user && !str(user.pass_hash)) };
    },
  }),

  setupAdmin: defineAction({
    description: "Primeiro acesso: cria a senha da conta administradora (uma única vez) e abre a sessão.",
    request: z.object({
      email: z.string().trim().min(3).max(200),
      password: z.string().min(6).max(200),
      remember: z.boolean().default(true),
    }),
    response: z.object({
      token: z.string(),
      user: z.object({ id: z.number(), name: z.string(), email: z.string(), role: z.string(), mustChangePassword: z.boolean() }),
      termsAccepted: z.boolean(),
      termsVersion: z.string(),
    }),
    async handler(args) {
      await ensureInitialAdmin();
      if (args.email.toLowerCase() !== INITIAL_ADMIN.email.toLowerCase()) {
        throw new Error("O primeiro acesso é somente para a conta administradora.");
      }
      const user = await get(sql`SELECT * FROM users WHERE lower(email) = ${INITIAL_ADMIN.email.toLowerCase()}`);
      if (!user) throw new Error("Conta administradora não encontrada.");
      if (str(user.pass_hash)) {
        throw new Error("A senha do administrador já foi criada. Faça login normalmente.");
      }
      const t = now();
      await run(sql`UPDATE users SET pass_hash = ${await hashPassword(args.password)}, must_change_password = 0, updated_at = ${t} WHERE id = ${num(user.id)}`);
      const token = randomToken();
      const expires = t + (args.remember ? 7 * 24 : 12) * 60 * 60 * 1000;
      await run(
        sql`INSERT INTO sessions (user_id, token_hash, created_at, last_seen_at, expires_at)
            VALUES (${num(user.id)}, ${await sha256Hex(token)}, ${t}, ${t}, ${expires})`,
      );
      await audit(
        { id: num(user.id), name: str(user.name), email: str(user.email), role: str(user.role), mustChangePassword: false },
        "primeiro_acesso_admin",
        "Senha do administrador criada no primeiro acesso",
      );
      return {
        token,
        user: {
          id: num(user.id), name: str(user.name), email: str(user.email),
          role: str(user.role), mustChangePassword: false,
        },
        termsAccepted: false,
        termsVersion: TERMS_VERSION,
      };
    },
  }),

  logout: defineAction({
    description: "Encerra a sessão atual.",
    request: z.object({ token: tokenField }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      await run(sql`DELETE FROM sessions WHERE token_hash = ${await sha256Hex(args.token)}`);
      return ok();
    },
  }),

  acceptTerms: defineAction({
    description: "Registra o aceite explícito do Termo de Uso pelo usuário autenticado.",
    request: z.object({ token: tokenField }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token);
      const existing = await get(sql`SELECT id FROM terms_acceptances WHERE user_id = ${user.id} ORDER BY id LIMIT 1`,
      );
      if (!existing) {
        await run(sql`INSERT INTO terms_acceptances (user_id, version, accepted_at) VALUES (${user.id}, ${TERMS_VERSION}, ${now()})`,
        );
        await audit(user, "aceite_termos", `Versão ${TERMS_VERSION}`);
      }
      return ok();
    },
  }),

  resetTermsForDelivery: defineAction({
    description: "Administrador prepara a entrega ao cliente: apaga o aceite do termo desta conta e encerra as sessões, para o termo aparecer uma única vez no próximo login do cliente.",
    request: z.object({ token: tokenField }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token, ["admin"]);
      await run(sql`DELETE FROM terms_acceptances WHERE user_id = ${user.id}`);
      await run(sql`DELETE FROM sessions WHERE user_id = ${user.id}`);
      await audit(user, "preparar_entrega_termo", "Aceite apagado para o cliente aceitar no primeiro acesso");
      return ok();
    },
  }),

  changePassword: defineAction({
    description: "Altera a senha do próprio usuário conferindo a senha atual.",
    request: z.object({
      token: tokenField,
      currentPassword: z.string().min(1).max(200),
      newPassword: z.string().min(6).max(200),
    }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token);
      const row = await get(sql`SELECT pass_hash FROM users WHERE id = ${user.id}`);
      if (!row || !(await verifyPassword(args.currentPassword, str(row.pass_hash)))) {
        throw new Error("Senha atual incorreta.");
      }
      await run(sql`UPDATE users SET pass_hash = ${await hashPassword(args.newPassword)}, must_change_password = 0, updated_at = ${now()} WHERE id = ${user.id}`,
      );
      await audit(user, "alterar_senha");
      return ok();
    },
  }),

  generateRecoveryCode: defineAction({
    description: "Gera um código de recuperação de senha, exibido uma única vez e enviado para o e-mail de recuperação cadastrado.",
    request: z.object({ token: tokenField }),
    response: z.object({ code: z.string(), email: z.string(), emailRequested: z.boolean() }),
    async handler(args) {
      const user = await requireUser(args.token);
      const code = randomToken().slice(0, 16).toUpperCase();
      await run(sql`UPDATE users SET recovery_hash = ${await hashPassword(code)}, updated_at = ${now()} WHERE id = ${user.id}`);
      await audit(user, "gerar_codigo_recuperacao");
      // Envia o código para o e-mail de recuperação quando um provedor
      // (Resend) estiver configurado nas variáveis de ambiente. Sem
      // provedor, o código continua válido, exibido uma única vez na tela
      // e com botão de envio manual para o mesmo endereço.
      const emailRequested = await sendRecoveryEmail(RECOVERY_EMAIL, user.email, code);
      return { code, email: RECOVERY_EMAIL, emailRequested };
    },
  }),

  recoverPassword: defineAction({
    description: "Redefine a senha usando o código de recuperação gerado nas configurações.",
    request: z.object({
      email: z.string().trim().min(3).max(200),
      code: z.string().trim().min(6).max(100),
      newPassword: z.string().min(6).max(200),
    }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      await ensureInitialAdmin();
      const email = args.email.toLowerCase();
      const since = now() - 15 * 60 * 1000;
      const fails = await get(sql`SELECT COUNT(*) AS c FROM login_attempts WHERE email = ${email} AND success = 0 AND created_at > ${since}`,
      );
      if (num(fails?.c) >= 5) throw new Error("Muitas tentativas. Aguarde 15 minutos.");
      const user = await get(sql`SELECT * FROM users WHERE lower(email) = ${email} AND active = 1`);
      const valid = user?.recovery_hash ? await verifyPassword(args.code.toUpperCase(), str(user.recovery_hash)) : false;
      await run(sql`INSERT INTO login_attempts (email, success, created_at) VALUES (${email}, ${valid ? 1 : 0}, ${now()})`);
      if (!user || !valid) throw new Error("Código de recuperação inválido. Peça ao administrador para redefinir sua senha.");
      await run(sql`UPDATE users SET pass_hash = ${await hashPassword(args.newPassword)}, recovery_hash = NULL, must_change_password = 0, updated_at = ${now()} WHERE id = ${num(user.id)}`,
      );
      await run(sql`DELETE FROM sessions WHERE user_id = ${num(user.id)}`);
      return ok();
    },
  }),

  getState: defineAction({
    description: "Retorna todos os dados do sistema para o usuário autenticado (respeitando o perfil).",
    request: z.object({ token: tokenField }),
    response: z.object({
      user: z.object({ id: z.number(), name: z.string(), email: z.string(), role: z.string(), mustChangePassword: z.boolean() }),
      termsAccepted: z.boolean(),
      termsVersion: z.string(),
      data: z.record(z.string(), z.array(z.record(z.string(), z.any()))),
      fileUrls: z.record(z.string(), z.string()),
    }),
    async handler(args) {
      const user = await requireUser(args.token);
      const accepted = await get(sql`SELECT id FROM terms_acceptances WHERE user_id = ${user.id} ORDER BY id LIMIT 1`,
      );
      const isSeller = user.role === "vendedor";
      const queries: Record<string, ReturnType<typeof sql>> = {
        customers: sql`SELECT * FROM customers ORDER BY name`,
        products: sql`SELECT * FROM products ORDER BY archived, name`,
        variants: sql`SELECT * FROM variants ORDER BY product_id, color, size`,
        stockMovements: sql`SELECT * FROM stock_movements ORDER BY id DESC LIMIT 300`,
        sales: sql`SELECT * FROM sales ORDER BY sold_at DESC LIMIT 1000`,
        saleItems: sql`SELECT * FROM sale_items ORDER BY id`,
        debts: sql`SELECT * FROM debts ORDER BY due_date, id DESC LIMIT 1000`,
        installments: sql`SELECT * FROM installments ORDER BY due_date, id LIMIT 2000`,
        payments: sql`SELECT * FROM payments ORDER BY paid_at DESC LIMIT 2000`,
        expenses: isSeller ? sql`SELECT * FROM expenses WHERE false` : sql`SELECT * FROM expenses ORDER BY due_date DESC, id DESC LIMIT 1000`,
        suppliers: sql`SELECT * FROM suppliers ORDER BY name`,
        purchases: sql`SELECT * FROM purchases ORDER BY id DESC LIMIT 500`,
        purchaseItems: sql`SELECT * FROM purchase_items ORDER BY id`,
        goals: isSeller ? sql`SELECT * FROM goals WHERE false` : sql`SELECT * FROM goals ORDER BY ends_on DESC`,
        cashSessions: isSeller ? sql`SELECT * FROM cash_sessions WHERE false` : sql`SELECT * FROM cash_sessions ORDER BY id DESC LIMIT 100`,
        cashMovements: isSeller ? sql`SELECT * FROM cash_movements WHERE false` : sql`SELECT * FROM cash_movements ORDER BY id DESC LIMIT 1000`,
        exchanges: sql`SELECT * FROM exchanges ORDER BY id DESC LIMIT 500`,
        users: user.role === "admin"
          ? sql`SELECT id, name, email, role, active, must_change_password, created_at FROM users ORDER BY name`
          : sql`SELECT id, name, email, role, active FROM users WHERE id = ${user.id}`,
        backups: user.role === "admin" ? sql`SELECT * FROM backups ORDER BY id DESC LIMIT 50` : sql`SELECT * FROM backups WHERE false`,
        audit: user.role === "admin" ? sql`SELECT * FROM audit_log ORDER BY id DESC LIMIT 200` : sql`SELECT * FROM audit_log WHERE false`,
        notificationReads: sql`SELECT notif_key FROM notification_reads WHERE user_id = ${user.id}`,
        termsAcceptances: sql`SELECT * FROM terms_acceptances WHERE user_id = ${user.id} ORDER BY id DESC`,
      };
      const data: Record<string, Row[]> = {};
      for (const [key, query] of Object.entries(queries)) data[key] = await all(query);
      const fileUrls: Record<string, string> = {};
      const keys = new Set<string>();
      for (const p of data.products ?? []) if (p.photo_key) keys.add(str(p.photo_key));
      for (const e of data.expenses ?? []) if (e.attachment_key) keys.add(str(e.attachment_key));
      await Promise.all([...keys].slice(0, 1000).map(async (key) => {
        try {
          fileUrls[key] = await blobs.getUrl(key);
        } catch {
          /* arquivo ausente: interface mostra o estado sem foto */
        }
      }));
      return {
        user: { id: user.id, name: user.name, email: user.email, role: user.role, mustChangePassword: user.mustChangePassword },
        termsAccepted: Boolean(accepted),
        termsVersion: TERMS_VERSION,
        data,
        fileUrls,
      };
    },
  }),

  saveCustomer: defineAction({
    description: "Cadastra ou edita um cliente.",
    request: z.object({
      token: tokenField, id: optId,
      name: z.string().trim().min(2).max(160), cpf: text(20), neighborhood: text(120),
      street: text(160), houseNumber: text(30), phone: text(30), whatsapp: text(30), notes: text(500),
    }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token);
      const t = now();
      if (args.id) {
        await run(sql`UPDATE customers SET name=${args.name}, cpf=${args.cpf}, neighborhood=${args.neighborhood},
          street=${args.street}, house_number=${args.houseNumber}, phone=${args.phone}, whatsapp=${args.whatsapp},
          notes=${args.notes}, updated_at=${t} WHERE id=${args.id}`);
        await audit(user, "editar_cliente", args.name);
        return ok(args.id);
      }
      const row = await get(sql`INSERT INTO customers (name, cpf, neighborhood, street, house_number, phone, whatsapp, notes, created_at, updated_at)
        VALUES (${args.name}, ${args.cpf}, ${args.neighborhood}, ${args.street}, ${args.houseNumber}, ${args.phone}, ${args.whatsapp}, ${args.notes}, ${t}, ${t}) RETURNING id`);
      await audit(user, "cadastrar_cliente", args.name);
      return ok(num(row?.id));
    },
  }),

  deleteCustomer: defineAction({
    description: "Exclui um cliente sem histórico financeiro (admin/gerente).",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token, ["admin", "gerente"]);
      const refs = await get(sql`SELECT
        (SELECT COUNT(*) FROM sales WHERE customer_id=${args.id}) +
        (SELECT COUNT(*) FROM debts WHERE customer_id=${args.id}) +
        (SELECT COUNT(*) FROM installments WHERE customer_id=${args.id}) AS c`);
      if (num(refs?.c) > 0) throw new Error("Cliente possui histórico de compras e não pode ser excluído.");
      await run(sql`DELETE FROM customers WHERE id=${args.id}`);
      await audit(user, "excluir_cliente", `#${args.id}`);
      return ok();
    },
  }),

  saveProduct: defineAction({
    description: "Cadastra ou edita produto com variantes de tamanho/cor e foto opcional.",
    request: z.object({
      token: tokenField, id: optId,
      name: z.string().trim().min(2).max(160), description: text(600), category: text(80), code: text(60),
      priceCents: cents, costCents: cents, lowStockThreshold: z.number().int().min(0).max(1000).default(3),
      photoBase64: z.string().max(4_000_000).optional(), photoMime: z.string().max(60).optional(),
      removePhoto: z.boolean().default(false),
      variants: z.array(z.object({
        id: optId, size: text(200), color: text(300), quantity: z.number().int().min(0).max(100000),
      })).max(200).default([]),
    }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token, ["admin", "gerente"]);
      const t = now();
      let productId = args.id ?? 0;
      let photoKey: string | null | undefined;
      if (args.photoBase64) {
        const mime = args.photoMime && /^image\/(jpeg|png|webp)$/.test(args.photoMime) ? args.photoMime : "image/jpeg";
        const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
        photoKey = `products/${Date.now()}-${randomToken().slice(0, 8)}.${ext}`;
        await blobs.put(photoKey, unb64(args.photoBase64) as Uint8Array, { contentType: mime });
      } else if (args.removePhoto) photoKey = null;
      if (productId) {
        const current = await get(sql`SELECT photo_key FROM products WHERE id=${productId}`);
        if (!current) throw new Error("Produto não encontrado.");
        const oldKey = current.photo_key ? str(current.photo_key) : null;
        const finalKey = photoKey === undefined ? oldKey : photoKey;
        await run(sql`UPDATE products SET name=${args.name}, description=${args.description}, category=${args.category},
          code=${args.code}, price_cents=${args.priceCents}, cost_cents=${args.costCents},
          low_stock_threshold=${args.lowStockThreshold}, photo_key=${finalKey}, updated_at=${t} WHERE id=${productId}`);
        if (oldKey && oldKey !== finalKey) {
          try { await blobs.delete(oldKey); } catch { /* foto antiga já ausente */ }
        }
      } else {
        const row = await get(sql`INSERT INTO products (name, description, category, code, price_cents, cost_cents, photo_key, low_stock_threshold, created_at, updated_at)
          VALUES (${args.name}, ${args.description}, ${args.category}, ${args.code}, ${args.priceCents}, ${args.costCents}, ${photoKey ?? null}, ${args.lowStockThreshold}, ${t}, ${t}) RETURNING id`);
        productId = num(row?.id);
      }
      const keepIds: number[] = [];
      for (const v of args.variants) {
        if (v.id) {
          const current = await get(sql`SELECT quantity FROM variants WHERE id=${v.id} AND product_id=${productId}`);
          if (!current) continue;
          keepIds.push(v.id);
          await run(sql`UPDATE variants SET size=${v.size}, color=${v.color}, updated_at=${t} WHERE id=${v.id}`);
          const delta = v.quantity - num(current.quantity);
          if (delta !== 0) await adjustVariant(v.id, delta, "ajuste", "Ajuste no cadastro do produto", user.name);
        } else {
          const row = await get(sql`INSERT INTO variants (product_id, size, color, quantity, created_at, updated_at)
            VALUES (${productId}, ${v.size}, ${v.color}, ${v.quantity}, ${t}, ${t}) RETURNING id`);
          const vid = num(row?.id);
          keepIds.push(vid);
          if (v.quantity > 0) {
            await run(sql`INSERT INTO stock_movements (product_id, variant_id, kind, quantity, reason, user_name, created_at)
              VALUES (${productId}, ${vid}, 'entrada', ${v.quantity}, 'Cadastro inicial', ${user.name}, ${t})`);
          }
        }
      }
      const existing = await all(sql`SELECT id, quantity FROM variants WHERE product_id=${productId}`);
      for (const v of existing) {
        if (!keepIds.includes(num(v.id))) {
          // O cadastro guarda cores/tamanhos disponíveis e a quantidade
          // total numa variação única; as variações antigas (uma por
          // cor/tamanho) são consolidadas nela ao editar o produto.
          await run(sql`DELETE FROM variants WHERE id=${num(v.id)}`);
        }
      }
      await audit(user, args.id ? "editar_produto" : "cadastrar_produto", args.name);
      return ok(productId);
    },
  }),

  setProductPhoto: defineAction({
    description: "Coloca, troca ou remove a foto de um produto do estoque (foto salva no servidor).",
    request: z.object({
      token: tokenField, id: z.number().int().positive(),
      photoBase64: z.string().max(4_000_000).optional(), photoMime: z.string().max(60).optional(),
      removePhoto: z.boolean().default(false),
    }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token, ["admin", "gerente"]);
      const product = await get(sql`SELECT name, photo_key FROM products WHERE id=${args.id}`);
      if (!product) throw new Error("Produto não encontrado.");
      const oldKey = product.photo_key ? str(product.photo_key) : null;
      let newKey: string | null = oldKey;
      if (args.photoBase64) {
        const mime = args.photoMime && /^image\/(jpeg|png|webp)$/.test(args.photoMime) ? args.photoMime : "image/jpeg";
        const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
        newKey = `products/${Date.now()}-${randomToken().slice(0, 8)}.${ext}`;
        await blobs.put(newKey, unb64(args.photoBase64) as Uint8Array, { contentType: mime });
      } else if (args.removePhoto) {
        newKey = null;
      } else {
        throw new Error("Escolha uma foto da galeria ou confirme a remoção.");
      }
      await run(sql`UPDATE products SET photo_key=${newKey}, updated_at=${now()} WHERE id=${args.id}`);
      if (oldKey && oldKey !== newKey) {
        try { await blobs.delete(oldKey); } catch { /* foto antiga já ausente */ }
      }
      await audit(user, newKey ? "foto_produto" : "remover_foto_produto", str(product.name));
      return ok(args.id);
    },
  }),

  archiveProduct: defineAction({
    description: "Arquiva ou reativa um produto.",
    request: z.object({ token: tokenField, id: z.number().int().positive(), archived: z.boolean() }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token, ["admin", "gerente"]);
      await run(sql`UPDATE products SET archived=${args.archived ? 1 : 0}, updated_at=${now()} WHERE id=${args.id}`);
      await audit(user, args.archived ? "arquivar_produto" : "reativar_produto", `#${args.id}`);
      return ok();
    },
  }),

  deleteProduct: defineAction({
    description: "Remove definitivamente um produto do estoque, com suas informações, foto e movimentações (admin/gerente).",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token, ["admin", "gerente"]);
      const product = await get(sql`SELECT name, photo_key FROM products WHERE id=${args.id}`);
      if (!product) throw new Error("Produto não encontrado.");
      // Remove o produto e as informações dele no estoque. O histórico de
      // vendas/compras continua (a descrição da peça fica registrada lá).
      await run(sql`DELETE FROM stock_movements WHERE product_id=${args.id}`);
      await run(sql`DELETE FROM variants WHERE product_id=${args.id}`);
      await run(sql`DELETE FROM products WHERE id=${args.id}`);
      if (product.photo_key) {
        try { await blobs.delete(str(product.photo_key)); } catch { /* foto já ausente */ }
      }
      await audit(user, "remover_produto", str(product.name));
      return ok();
    },
  }),

  adjustStock: defineAction({
    description: "Registra entrada ou saída manual de estoque de uma variação.",
    request: z.object({
      token: tokenField, variantId: z.number().int().positive(),
      delta: z.number().int().min(-100000).max(100000), reason: text(300),
      allowNegative: z.boolean().default(false),
    }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token, ["admin", "gerente"]);
      if (args.delta === 0) throw new Error("Informe uma quantidade diferente de zero.");
      if (args.allowNegative && user.role !== "admin") throw new Error("Estoque negativo exige autorização do administrador.");
      await adjustVariant(args.variantId, args.delta, args.delta > 0 ? "entrada" : "saida", args.reason || "Movimentação manual", user.name, args.allowNegative);
      await audit(user, "movimentar_estoque", `${args.delta > 0 ? "+" : ""}${args.delta} — ${args.reason}`);
      return ok();
    },
  }),

  createSale: defineAction({
    description: "Registra uma venda, baixa o estoque e gera recebimento, parcelas ou fiado conforme o pagamento.",
    request: z.object({
      token: tokenField, customerId: optId, customerName: text(160),
      // Informações do cliente preenchidas na venda fiada/parcelada:
      // viram cadastro do cliente e alimentam o lembrete de WhatsApp.
      customerCpf: text(20), customerNeighborhood: text(120), customerStreet: text(160),
      customerHouseNumber: text(30), customerWhatsapp: text(30),
      paymentMethod: z.enum(["dinheiro", "pix", "debito", "credito", "parcelado", "posterior"]),
      discountCents: cents.default(0), notes: text(500),
      installmentsCount: z.number().int().min(1).max(24).default(1),
      firstDueDate: dateStr.optional(), downPaymentCents: cents.default(0),
      items: z.array(z.object({
        productId: optId, variantId: optId, description: z.string().trim().min(1).max(200),
        size: text(30), color: text(60), quantity: z.number().int().min(1).max(1000),
        unitPriceCents: cents, unitCostCents: cents.default(0),
      })).min(1).max(100),
    }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token);
      const subtotal = args.items.reduce((s, i) => s + i.quantity * i.unitPriceCents, 0);
      const cost = args.items.reduce((s, i) => s + i.quantity * i.unitCostCents, 0);
      const total = Math.max(0, subtotal - args.discountCents);
      if (total <= 0) throw new Error("O total da venda deve ser maior que zero.");
      if ((args.paymentMethod === "parcelado" || args.paymentMethod === "posterior") && !args.customerId && !args.customerName) {
        throw new Error("Selecione ou informe o cliente para venda parcelada ou fiado.");
      }
      // Valida estoque antes de gravar qualquer coisa.
      for (const item of args.items) {
        if (item.variantId) {
          const v = await get(sql`SELECT quantity FROM variants WHERE id=${item.variantId}`);
          if (!v || num(v.quantity) < item.quantity) throw new Error(`Estoque insuficiente para ${item.description}.`);
        }
      }
      const t = now();
      let customerName = args.customerName;
      let customer: Row | undefined;
      let customerId: number | null = args.customerId ?? null;
      if (customerId) {
        customer = await get(sql`SELECT * FROM customers WHERE id=${customerId}`);
        if (customer) customerName = args.customerName || str(customer.name);
      }
      // Fiado/parcelado: as informações digitadas na venda viram (ou
      // atualizam) o cadastro do cliente, para o lembrete de WhatsApp e o
      // histórico funcionarem sem precisar cadastrar antes em outra tela.
      const info = {
        cpf: args.customerCpf || str(customer?.cpf),
        neighborhood: args.customerNeighborhood || str(customer?.neighborhood),
        street: args.customerStreet || str(customer?.street),
        houseNumber: args.customerHouseNumber || str(customer?.house_number),
        whatsapp: args.customerWhatsapp || str(customer?.whatsapp) || str(customer?.phone),
      };
      const needsCustomer = args.paymentMethod === "posterior" || args.paymentMethod === "parcelado";
      if (needsCustomer && customerName) {
        if (customerId && customer) {
          await run(sql`UPDATE customers SET name=${customerName}, cpf=${info.cpf}, neighborhood=${info.neighborhood},
            street=${info.street}, house_number=${info.houseNumber}, whatsapp=${info.whatsapp}, updated_at=${t}
            WHERE id=${customerId}`);
        } else {
          const created = await get(sql`INSERT INTO customers (name, cpf, neighborhood, street, house_number, phone, whatsapp, notes, created_at, updated_at)
            VALUES (${customerName}, ${info.cpf}, ${info.neighborhood}, ${info.street}, ${info.houseNumber}, ${info.whatsapp}, ${info.whatsapp}, '', ${t}, ${t}) RETURNING id`);
          customerId = num(created?.id) || null;
        }
      }
      const sale = await get(sql`INSERT INTO sales (customer_id, customer_name, subtotal_cents, discount_cents, total_cents, cost_cents, payment_method, status, sold_at, notes, created_by, created_at, updated_at)
        VALUES (${customerId}, ${customerName}, ${subtotal}, ${args.discountCents}, ${total}, ${cost}, ${args.paymentMethod}, 'concluida', ${t}, ${args.notes}, ${user.name}, ${t}, ${t}) RETURNING id`);
      const saleId = num(sale?.id);
      for (const item of args.items) {
        await run(sql`INSERT INTO sale_items (sale_id, product_id, variant_id, description, size, color, quantity, unit_price_cents, unit_cost_cents)
          VALUES (${saleId}, ${item.productId ?? null}, ${item.variantId ?? null}, ${item.description}, ${item.size}, ${item.color}, ${item.quantity}, ${item.unitPriceCents}, ${item.unitCostCents})`);
        if (item.variantId) await adjustVariant(item.variantId, -item.quantity, "venda", `Venda #${saleId}`, user.name);
      }
      const today = new Date(t).toISOString().slice(0, 10);
      if (args.paymentMethod === "parcelado") {
        const remaining = total - Math.min(args.downPaymentCents, total);
        if (args.downPaymentCents > 0) {
          await run(sql`INSERT INTO payments (kind, ref_id, customer_id, customer_name, amount_cents, method, paid_at, note, created_by, created_at)
            VALUES ('sale', ${saleId}, ${customerId}, ${customerName}, ${Math.min(args.downPaymentCents, total)}, 'pix', ${t}, 'Entrada da venda parcelada', ${user.name}, ${t})`);
        }
        const count = args.installmentsCount;
        const base = Math.floor(remaining / count);
        const firstDue = args.firstDueDate ?? today;
        for (let i = 0; i < count; i++) {
          const amount = i === count - 1 ? remaining - base * (count - 1) : base;
          const due = new Date(`${firstDue}T12:00:00`);
          due.setMonth(due.getMonth() + i);
          await run(sql`INSERT INTO installments (sale_id, customer_id, customer_name, description, number, total_count, amount_cents, paid_cents, due_date, created_at, updated_at)
            VALUES (${saleId}, ${customerId}, ${customerName}, ${`Venda #${saleId}`}, ${i + 1}, ${count}, ${amount}, 0, ${due.toISOString().slice(0, 10)}, ${t}, ${t})`);
        }
      } else if (args.paymentMethod === "posterior") {
        const itemsText = args.items.map((i) => `${i.quantity}x ${i.description}${i.size ? ` (${i.size})` : ""}${i.color ? ` ${i.color}` : ""}`).join(", ");
        const itemsJson = JSON.stringify(args.items.map((i) => ({ description: i.description, quantity: i.quantity, unitPriceCents: i.unitPriceCents })));
        await run(sql`INSERT INTO debts (customer_id, customer_name, cpf, neighborhood, street, house_number, whatsapp, items_text, items_json, total_cents, paid_cents, purchase_date, due_date, status, sale_id, notes, created_by, created_at, updated_at)
          VALUES (${customerId}, ${customerName}, ${info.cpf}, ${info.neighborhood}, ${info.street}, ${info.houseNumber},
          ${info.whatsapp}, ${itemsText}, ${itemsJson}, ${total}, 0, ${today}, ${args.firstDueDate ?? today}, 'pendente', ${saleId}, ${args.notes}, ${user.name}, ${t}, ${t})`);
      } else {
        await run(sql`INSERT INTO payments (kind, ref_id, customer_id, customer_name, amount_cents, method, paid_at, note, created_by, created_at)
          VALUES ('sale', ${saleId}, ${customerId}, ${customerName}, ${total}, ${args.paymentMethod}, ${t}, '', ${user.name}, ${t})`);
      }
      await audit(user, "registrar_venda", `#${saleId} — R$ ${(total / 100).toFixed(2)} (${args.paymentMethod})`);
      return ok(saleId);
    },
  }),

  cancelSale: defineAction({
    description: "Cancela uma venda com estorno de estoque e dos recebimentos (admin/gerente).",
    request: z.object({ token: tokenField, id: z.number().int().positive(), reason: text(300) }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token, ["admin", "gerente"]);
      const sale = await get(sql`SELECT * FROM sales WHERE id=${args.id}`);
      if (!sale) throw new Error("Venda não encontrada.");
      if (str(sale.status) === "cancelada") throw new Error("Esta venda já está cancelada.");
      const items = await all(sql`SELECT * FROM sale_items WHERE sale_id=${args.id}`);
      for (const item of items) {
        if (item.variant_id) await adjustVariant(num(item.variant_id), num(item.quantity), "estorno", `Cancelamento da venda #${args.id}`, user.name);
      }
      await run(sql`UPDATE payments SET reversed=1 WHERE kind='sale' AND ref_id=${args.id}`);
      await run(sql`DELETE FROM installments WHERE sale_id=${args.id} AND paid_cents=0`);
      await run(sql`UPDATE debts SET status='cancelado', updated_at=${now()} WHERE sale_id=${args.id} AND paid_cents=0`);
      await run(sql`UPDATE sales SET status='cancelada', cancelled_at=${now()}, cancel_reason=${args.reason}, updated_at=${now()} WHERE id=${args.id}`);
      await audit(user, "cancelar_venda", `#${args.id} — ${args.reason}`);
      return ok();
    },
  }),

  saveDebt: defineAction({
    description: "Cadastra ou edita uma compra fiada (pagamento posterior) com peças descritas manualmente.",
    request: z.object({
      token: tokenField, id: optId, customerId: optId,
      customerName: z.string().trim().min(2).max(160), cpf: text(20), neighborhood: text(120),
      street: text(160), houseNumber: text(30), whatsapp: text(30),
      items: z.array(z.object({
        description: z.string().trim().min(1).max(200),
        quantity: z.number().int().min(1).max(1000), unitPriceCents: cents,
      })).min(1).max(100),
      purchaseDate: dateStr, dueDate: dateStr, notes: text(500),
    }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token);
      const total = args.items.reduce((s, i) => s + i.quantity * i.unitPriceCents, 0);
      if (total <= 0) throw new Error("Informe o valor das peças retiradas.");
      const itemsText = args.items.map((i) => `${i.quantity}x ${i.description}`).join(", ");
      const itemsJson = JSON.stringify(args.items);
      const t = now();
      let customerId = args.customerId ?? null;
      if (!customerId && !args.id) {
        const created = await get(sql`INSERT INTO customers (name, cpf, neighborhood, street, house_number, phone, whatsapp, notes, created_at, updated_at)
          VALUES (${args.customerName}, ${args.cpf}, ${args.neighborhood}, ${args.street}, ${args.houseNumber}, ${args.whatsapp}, ${args.whatsapp}, '', ${t}, ${t}) RETURNING id`);
        customerId = num(created?.id);
      }
      if (args.id) {
        const current = await get(sql`SELECT paid_cents, status FROM debts WHERE id=${args.id}`);
        if (!current) throw new Error("Registro não encontrado.");
        if (str(current.status) === "pago") throw new Error("Compra já paga não pode ser editada.");
        const paid = num(current.paid_cents);
        const status = paid >= total ? "pago" : paid > 0 ? "parcial" : "pendente";
        await run(sql`UPDATE debts SET customer_name=${args.customerName}, cpf=${args.cpf}, neighborhood=${args.neighborhood},
          street=${args.street}, house_number=${args.houseNumber}, whatsapp=${args.whatsapp}, items_text=${itemsText},
          items_json=${itemsJson}, total_cents=${total}, purchase_date=${args.purchaseDate}, due_date=${args.dueDate},
          status=${status}, notes=${args.notes}, updated_at=${t} WHERE id=${args.id}`);
        await audit(user, "editar_fiado", `${args.customerName} — R$ ${(total / 100).toFixed(2)}`);
        return ok(args.id);
      }
      const row = await get(sql`INSERT INTO debts (customer_id, customer_name, cpf, neighborhood, street, house_number, whatsapp, items_text, items_json, total_cents, paid_cents, purchase_date, due_date, status, notes, created_by, created_at, updated_at)
        VALUES (${customerId}, ${args.customerName}, ${args.cpf}, ${args.neighborhood}, ${args.street}, ${args.houseNumber}, ${args.whatsapp},
        ${itemsText}, ${itemsJson}, ${total}, 0, ${args.purchaseDate}, ${args.dueDate}, 'pendente', ${args.notes}, ${user.name}, ${t}, ${t}) RETURNING id`);
      await audit(user, "registrar_fiado", `${args.customerName} — R$ ${(total / 100).toFixed(2)}`);
      return ok(num(row?.id));
    },
  }),

  payDebt: defineAction({
    description: "Registra pagamento total ou parcial de uma compra fiada.",
    request: z.object({
      token: tokenField, id: z.number().int().positive(), amountCents: cents,
      method: z.enum(["dinheiro", "pix", "debito", "credito"]).default("pix"),
    }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token);
      const debt = await get(sql`SELECT * FROM debts WHERE id=${args.id}`);
      if (!debt) throw new Error("Registro não encontrado.");
      const remaining = num(debt.total_cents) - num(debt.paid_cents);
      if (remaining <= 0) throw new Error("Esta compra já está paga.");
      const amount = Math.min(args.amountCents, remaining);
      if (amount <= 0) throw new Error("Informe um valor maior que zero.");
      const paid = num(debt.paid_cents) + amount;
      const status = paid >= num(debt.total_cents) ? "pago" : "parcial";
      const t = now();
      await run(sql`UPDATE debts SET paid_cents=${paid}, status=${status}, updated_at=${t} WHERE id=${args.id}`);
      await run(sql`INSERT INTO payments (kind, ref_id, customer_id, customer_name, amount_cents, method, paid_at, note, created_by, created_at)
        VALUES ('debt', ${args.id}, ${debt.customer_id ? num(debt.customer_id) : null}, ${str(debt.customer_name)}, ${amount}, ${args.method}, ${t}, ${status === "pago" ? "Quitação do fiado" : "Pagamento parcial do fiado"}, ${user.name}, ${t})`);
      await audit(user, "receber_fiado", `${str(debt.customer_name)} — R$ ${(amount / 100).toFixed(2)} (${status})`);
      return ok(args.id);
    },
  }),

  payInstallment: defineAction({
    description: "Registra pagamento total ou parcial de uma parcela.",
    request: z.object({
      token: tokenField, id: z.number().int().positive(), amountCents: cents,
      method: z.enum(["dinheiro", "pix", "debito", "credito"]).default("pix"),
    }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token);
      const inst = await get(sql`SELECT * FROM installments WHERE id=${args.id}`);
      if (!inst) throw new Error("Parcela não encontrada.");
      const remaining = num(inst.amount_cents) - num(inst.paid_cents);
      if (remaining <= 0) throw new Error("Esta parcela já está paga.");
      const amount = Math.min(args.amountCents, remaining);
      if (amount <= 0) throw new Error("Informe um valor maior que zero.");
      const t = now();
      await run(sql`UPDATE installments SET paid_cents=${num(inst.paid_cents) + amount}, updated_at=${t} WHERE id=${args.id}`);
      await run(sql`INSERT INTO payments (kind, ref_id, customer_id, customer_name, amount_cents, method, paid_at, note, created_by, created_at)
        VALUES ('installment', ${args.id}, ${inst.customer_id ? num(inst.customer_id) : null}, ${str(inst.customer_name)}, ${amount}, ${args.method}, ${t},
        ${`Parcela ${num(inst.number)}/${num(inst.total_count)}`}, ${user.name}, ${t})`);
      await audit(user, "receber_parcela", `${str(inst.customer_name)} — R$ ${(amount / 100).toFixed(2)}`);
      return ok(args.id);
    },
  }),

  saveExpense: defineAction({
    description: "Cadastra ou edita uma despesa, com comprovante opcional.",
    request: z.object({
      token: tokenField, id: optId, name: z.string().trim().min(2).max(160),
      category: text(80), description: text(600), amountCents: cents,
      launchedDate: dateStr, dueDate: z.string().max(10).default(""),
      paymentMethod: text(40), status: z.enum(["paga", "pendente"]).default("pendente"),
      attachmentBase64: z.string().max(4_000_000).optional(), attachmentMime: z.string().max(80).optional(),
    }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token, ["admin", "gerente"]);
      const t = now();
      let attachmentKey: string | null | undefined;
      if (args.attachmentBase64) {
        const mime = args.attachmentMime && /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(args.attachmentMime) ? args.attachmentMime : "image/jpeg";
        const ext = mime === "application/pdf" ? "pdf" : mime === "image/png" ? "png" : "jpg";
        attachmentKey = `expenses/${Date.now()}-${randomToken().slice(0, 8)}.${ext}`;
        await blobs.put(attachmentKey, unb64(args.attachmentBase64) as Uint8Array, { contentType: mime });
      }
      const paidDate = args.status === "paga" ? args.launchedDate : null;
      if (args.id) {
        const current = await get(sql`SELECT attachment_key, paid_date FROM expenses WHERE id=${args.id}`);
        const finalKey = attachmentKey === undefined ? (current?.attachment_key ? str(current.attachment_key) : null) : attachmentKey;
        await run(sql`UPDATE expenses SET name=${args.name}, category=${args.category}, description=${args.description},
          amount_cents=${args.amountCents}, launched_date=${args.launchedDate}, due_date=${args.dueDate},
          paid_date=${args.status === "paga" ? (current?.paid_date ? str(current.paid_date) : paidDate) : null},
          payment_method=${args.paymentMethod}, status=${args.status}, attachment_key=${finalKey}, updated_at=${t} WHERE id=${args.id}`);
        await audit(user, "editar_despesa", args.name);
        return ok(args.id);
      }
      const row = await get(sql`INSERT INTO expenses (name, category, description, amount_cents, launched_date, due_date, paid_date, payment_method, status, attachment_key, created_by, created_at, updated_at)
        VALUES (${args.name}, ${args.category}, ${args.description}, ${args.amountCents}, ${args.launchedDate}, ${args.dueDate}, ${paidDate},
        ${args.paymentMethod}, ${args.status}, ${attachmentKey ?? null}, ${user.name}, ${t}, ${t}) RETURNING id`);
      await audit(user, "registrar_despesa", `${args.name} — R$ ${(args.amountCents / 100).toFixed(2)}`);
      return ok(num(row?.id));
    },
  }),

  deleteExpense: defineAction({
    description: "Exclui uma despesa (admin/gerente), com registro em auditoria.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token, ["admin", "gerente"]);
      const row = await get(sql`SELECT name, amount_cents FROM expenses WHERE id=${args.id}`);
      await run(sql`DELETE FROM expenses WHERE id=${args.id}`);
      await audit(user, "excluir_despesa", `${str(row?.name)} — R$ ${(num(row?.amount_cents) / 100).toFixed(2)}`);
      return ok();
    },
  }),

  saveSupplier: defineAction({
    description: "Cadastra ou edita um fornecedor.",
    request: z.object({
      token: tokenField, id: optId, name: z.string().trim().min(2).max(160),
      contactName: text(120), phone: text(30), whatsapp: text(30), address: text(300),
      document: text(30), notes: text(500),
    }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token, ["admin", "gerente"]);
      const t = now();
      if (args.id) {
        await run(sql`UPDATE suppliers SET name=${args.name}, contact_name=${args.contactName}, phone=${args.phone},
          whatsapp=${args.whatsapp}, address=${args.address}, document=${args.document}, notes=${args.notes}, updated_at=${t} WHERE id=${args.id}`);
        return ok(args.id);
      }
      const row = await get(sql`INSERT INTO suppliers (name, contact_name, phone, whatsapp, address, document, notes, created_at, updated_at)
        VALUES (${args.name}, ${args.contactName}, ${args.phone}, ${args.whatsapp}, ${args.address}, ${args.document}, ${args.notes}, ${t}, ${t}) RETURNING id`);
      await audit(user, "cadastrar_fornecedor", args.name);
      return ok(num(row?.id));
    },
  }),

  createPurchase: defineAction({
    description: "Registra compra de mercadorias de um fornecedor (estoque entra ao confirmar o recebimento).",
    request: z.object({
      token: tokenField, supplierId: optId, supplierName: text(160),
      purchaseDate: dateStr, paymentMethod: text(40),
      paymentStatus: z.enum(["pago", "pendente"]).default("pendente"),
      received: z.boolean().default(false), notes: text(500),
      items: z.array(z.object({
        productId: optId, variantId: optId, description: z.string().trim().min(1).max(200),
        size: text(30), color: text(60), quantity: z.number().int().min(1).max(100000), unitCostCents: cents,
      })).min(1).max(100),
    }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token, ["admin", "gerente"]);
      const total = args.items.reduce((s, i) => s + i.quantity * i.unitCostCents, 0);
      const t = now();
      let supplierName = args.supplierName;
      if (args.supplierId) {
        const s = await get(sql`SELECT name FROM suppliers WHERE id=${args.supplierId}`);
        if (s) supplierName = str(s.name);
      }
      const row = await get(sql`INSERT INTO purchases (supplier_id, supplier_name, total_cents, purchase_date, payment_method, payment_status, received, received_at, notes, created_by, created_at, updated_at)
        VALUES (${args.supplierId ?? null}, ${supplierName}, ${total}, ${args.purchaseDate}, ${args.paymentMethod}, ${args.paymentStatus},
        ${args.received ? 1 : 0}, ${args.received ? t : null}, ${args.notes}, ${user.name}, ${t}, ${t}) RETURNING id`);
      const purchaseId = num(row?.id);
      for (const item of args.items) {
        await run(sql`INSERT INTO purchase_items (purchase_id, product_id, variant_id, description, size, color, quantity, unit_cost_cents)
          VALUES (${purchaseId}, ${item.productId ?? null}, ${item.variantId ?? null}, ${item.description}, ${item.size}, ${item.color}, ${item.quantity}, ${item.unitCostCents})`);
        if (args.received && item.variantId) {
          await adjustVariant(item.variantId, item.quantity, "compra", `Compra #${purchaseId} — ${supplierName}`, user.name);
        }
      }
      if (args.paymentStatus === "pago") {
        await run(sql`INSERT INTO expenses (name, category, description, amount_cents, launched_date, due_date, paid_date, payment_method, status, created_by, created_at, updated_at)
          VALUES (${`Compra de mercadorias — ${supplierName}`}, 'Compras de mercadorias', ${`Compra #${purchaseId}`}, ${total}, ${args.purchaseDate}, ${args.purchaseDate}, ${args.purchaseDate}, ${args.paymentMethod}, 'paga', ${user.name}, ${t}, ${t})`);
      }
      await audit(user, "registrar_compra", `${supplierName} — R$ ${(total / 100).toFixed(2)}`);
      return ok(purchaseId);
    },
  }),

  receivePurchase: defineAction({
    description: "Confirma o recebimento de uma compra e dá entrada no estoque.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token, ["admin", "gerente"]);
      const purchase = await get(sql`SELECT * FROM purchases WHERE id=${args.id}`);
      if (!purchase) throw new Error("Compra não encontrada.");
      if (num(purchase.received) === 1) throw new Error("Esta compra já foi recebida.");
      const items = await all(sql`SELECT * FROM purchase_items WHERE purchase_id=${args.id}`);
      for (const item of items) {
        if (item.variant_id) await adjustVariant(num(item.variant_id), num(item.quantity), "compra", `Compra #${args.id}`, user.name);
      }
      await run(sql`UPDATE purchases SET received=1, received_at=${now()}, updated_at=${now()} WHERE id=${args.id}`);
      await audit(user, "receber_compra", `#${args.id}`);
      return ok();
    },
  }),

  saveGoal: defineAction({
    description: "Cadastra ou edita uma meta diária, semanal ou mensal.",
    request: z.object({
      token: tokenField, id: optId, period: z.enum(["diaria", "semanal", "mensal"]),
      targetCents: cents, startsOn: dateStr, endsOn: dateStr,
    }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token, ["admin", "gerente"]);
      const t = now();
      if (args.id) {
        await run(sql`UPDATE goals SET period=${args.period}, target_cents=${args.targetCents},
          starts_on=${args.startsOn}, ends_on=${args.endsOn}, updated_at=${t} WHERE id=${args.id}`);
        return ok(args.id);
      }
      const row = await get(sql`INSERT INTO goals (period, target_cents, starts_on, ends_on, created_at, updated_at)
        VALUES (${args.period}, ${args.targetCents}, ${args.startsOn}, ${args.endsOn}, ${t}, ${t}) RETURNING id`);
      await audit(user, "cadastrar_meta", `${args.period} — R$ ${(args.targetCents / 100).toFixed(2)}`);
      return ok(num(row?.id));
    },
  }),

  deleteGoal: defineAction({
    description: "Exclui uma meta.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      await requireUser(args.token, ["admin", "gerente"]);
      await run(sql`DELETE FROM goals WHERE id=${args.id}`);
      return ok();
    },
  }),

  cashOpen: defineAction({
    description: "Abre o caixa com saldo inicial.",
    request: z.object({ token: tokenField, openingCents: cents }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token, ["admin", "gerente"]);
      const open = await get(sql`SELECT id FROM cash_sessions WHERE closed_at IS NULL`);
      if (open) throw new Error("Já existe um caixa aberto. Feche o caixa atual antes de abrir outro.");
      const row = await get(sql`INSERT INTO cash_sessions (opening_cents, opened_at, opened_by)
        VALUES (${args.openingCents}, ${now()}, ${user.name}) RETURNING id`);
      await audit(user, "abrir_caixa", `Saldo inicial R$ ${(args.openingCents / 100).toFixed(2)}`);
      return ok(num(row?.id));
    },
  }),

  cashMove: defineAction({
    description: "Registra entrada, retirada ou despesa paga pelo caixa aberto.",
    request: z.object({
      token: tokenField, kind: z.enum(["entrada", "retirada", "despesa"]),
      method: z.enum(["dinheiro", "pix", "cartao"]).default("dinheiro"),
      amountCents: cents, description: text(300),
    }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token, ["admin", "gerente"]);
      const open = await get(sql`SELECT id FROM cash_sessions WHERE closed_at IS NULL`);
      if (!open) throw new Error("Nenhum caixa aberto.");
      if (args.amountCents <= 0) throw new Error("Informe um valor maior que zero.");
      await run(sql`INSERT INTO cash_movements (cash_session_id, kind, method, amount_cents, description, created_by, created_at)
        VALUES (${num(open.id)}, ${args.kind}, ${args.method}, ${args.amountCents}, ${args.description}, ${user.name}, ${now()})`);
      await audit(user, "movimentar_caixa", `${args.kind} R$ ${(args.amountCents / 100).toFixed(2)} — ${args.description}`);
      return ok();
    },
  }),

  cashClose: defineAction({
    description: "Fecha o caixa comparando o total esperado com o total contado.",
    request: z.object({ token: tokenField, countedCents: cents, notes: text(500) }),
    response: z.object({ ok: z.literal(true), expectedCents: z.number(), differenceCents: z.number() }),
    async handler(args) {
      const user = await requireUser(args.token, ["admin", "gerente"]);
      const open = await get(sql`SELECT * FROM cash_sessions WHERE closed_at IS NULL`);
      if (!open) throw new Error("Nenhum caixa aberto.");
      const moves = await all(sql`SELECT * FROM cash_movements WHERE cash_session_id=${num(open.id)}`);
      const received = await get(sql`SELECT COALESCE(SUM(amount_cents),0) AS s FROM payments
        WHERE reversed=0 AND paid_at >= ${num(open.opened_at)} AND method='dinheiro'`);
      let expected = num(open.opening_cents) + num(received?.s);
      for (const m of moves) {
        if (str(m.method) !== "dinheiro") continue;
        expected += str(m.kind) === "entrada" ? num(m.amount_cents) : -num(m.amount_cents);
      }
      await run(sql`UPDATE cash_sessions SET closed_at=${now()}, closed_by=${user.name},
        counted_cents=${args.countedCents}, expected_cents=${expected}, notes=${args.notes} WHERE id=${num(open.id)}`);
      await audit(user, "fechar_caixa", `Esperado R$ ${(expected / 100).toFixed(2)} — contado R$ ${(args.countedCents / 100).toFixed(2)}`);
      return { ok: true as const, expectedCents: expected, differenceCents: args.countedCents - expected };
    },
  }),

  saveExchange: defineAction({
    description: "Registra troca, devolução, reembolso ou crédito ao cliente.",
    request: z.object({
      token: tokenField, customerId: optId, customerName: text(160), saleId: optId,
      originalText: z.string().trim().min(1).max(300), replacementText: text(300),
      reason: text(300), kind: z.enum(["troca", "devolucao", "reembolso", "credito"]),
      amountCents: cents.default(0), exchangeDate: dateStr,
      returnVariantId: optId, takeVariantId: optId,
    }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token);
      const row = await get(sql`INSERT INTO exchanges (customer_id, customer_name, sale_id, original_text, replacement_text, reason, kind, amount_cents, exchange_date, created_by, created_at)
        VALUES (${args.customerId ?? null}, ${args.customerName}, ${args.saleId ?? null}, ${args.originalText}, ${args.replacementText},
        ${args.reason}, ${args.kind}, ${args.amountCents}, ${args.exchangeDate}, ${user.name}, ${now()}) RETURNING id`);
      if (args.returnVariantId) await adjustVariant(args.returnVariantId, 1, "troca_entrada", `Troca #${num(row?.id)}`, user.name);
      if (args.takeVariantId) await adjustVariant(args.takeVariantId, -1, "troca_saida", `Troca #${num(row?.id)}`, user.name);
      if (args.kind === "reembolso" && args.amountCents > 0) {
        await run(sql`INSERT INTO expenses (name, category, description, amount_cents, launched_date, due_date, paid_date, payment_method, status, created_by, created_at, updated_at)
          VALUES (${`Reembolso — ${args.customerName || "cliente"}`}, 'Outras despesas', ${args.reason}, ${args.amountCents}, ${args.exchangeDate}, ${args.exchangeDate}, ${args.exchangeDate}, 'pix', 'paga', ${user.name}, ${now()}, ${now()})`);
      }
      await audit(user, "registrar_troca", `${args.kind} — ${args.originalText}`);
      return ok(num(row?.id));
    },
  }),

  markNotificationRead: defineAction({
    description: "Marca uma notificação como lida para o usuário atual.",
    request: z.object({ token: tokenField, key: z.string().min(1).max(200) }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token);
      const existing = await get(sql`SELECT id FROM notification_reads WHERE user_id=${user.id} AND notif_key=${args.key}`);
      if (!existing) {
        await run(sql`INSERT INTO notification_reads (user_id, notif_key, read_at) VALUES (${user.id}, ${args.key}, ${now()})`);
      }
      return ok();
    },
  }),

  saveUser: defineAction({
    description: "Cria ou edita um funcionário com perfil de acesso (somente administrador).",
    request: z.object({
      token: tokenField, id: optId, name: z.string().trim().min(2).max(120),
      email: z.string().trim().min(3).max(200), role: z.enum(["admin", "gerente", "vendedor"]),
      active: z.boolean().default(true), password: z.string().max(200).optional(),
    }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token, ["admin"]);
      const email = args.email.toLowerCase();
      const t = now();
      if (args.id) {
        if (args.id === user.id && (!args.active || args.role !== "admin")) {
          throw new Error("Você não pode desativar nem rebaixar a própria conta de administrador.");
        }
        await run(sql`UPDATE users SET name=${args.name}, email=${email}, role=${args.role}, active=${args.active ? 1 : 0}, updated_at=${t} WHERE id=${args.id}`);
        if (args.password) {
          if (args.password.length < 6) throw new Error("A senha deve ter pelo menos 6 caracteres.");
          await run(sql`UPDATE users SET pass_hash=${await hashPassword(args.password)}, must_change_password=1, updated_at=${t} WHERE id=${args.id}`);
          await run(sql`DELETE FROM sessions WHERE user_id=${args.id}`);
        }
        await audit(user, "editar_usuario", `${args.name} (${args.role})`);
        return ok(args.id);
      }
      if (!args.password || args.password.length < 6) throw new Error("Defina uma senha inicial com pelo menos 6 caracteres.");
      const existing = await get(sql`SELECT id FROM users WHERE lower(email)=${email}`);
      if (existing) throw new Error("Já existe um usuário com este e-mail.");
      const row = await get(sql`INSERT INTO users (name, email, pass_hash, role, active, must_change_password, created_at, updated_at)
        VALUES (${args.name}, ${email}, ${await hashPassword(args.password)}, ${args.role}, ${args.active ? 1 : 0}, 1, ${t}, ${t}) RETURNING id`);
      await audit(user, "criar_usuario", `${args.name} (${args.role})`);
      return ok(num(row?.id));
    },
  }),

  completeDeliveryCleanup: defineAction({
    description: "Compatibilidade: na versão standalone não há arquivos de teste para limpar.",
    request: z.object({}),
    response: z.object({ ok: z.literal(true), removedFiles: z.number() }),
    async handler() {
      return { ok: true as const, removedFiles: 0 };
    },
  }),

  exportBackup: defineAction({
    description: "Gera e retorna o backup completo dos dados em JSON (somente administrador).",
    request: z.object({ token: tokenField }),
    response: z.object({ filename: z.string(), json: z.string() }),
    async handler(args) {
      const user = await requireUser(args.token, ["admin"]);
      await storeBackup("manual", user.name);
      const json = await buildBackupJson();
      await audit(user, "exportar_backup");
      return { filename: `sd-stored-backup-${new Date().toISOString().slice(0, 10)}.json`, json };
    },
  }),

  runBackup: defineAction({
    description: "Cria um backup manual armazenado no sistema (somente administrador).",
    request: z.object({ token: tokenField }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token, ["admin"]);
      const id = await storeBackup("manual", user.name);
      await audit(user, "criar_backup");
      return ok(id);
    },
  }),

  downloadBackup: defineAction({
    description: "Baixa um backup armazenado (somente administrador).",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: z.object({ url: z.string() }),
    async handler(args) {
      await requireUser(args.token, ["admin"]);
      const row = await get(sql`SELECT blob_key FROM backups WHERE id=${args.id}`);
      if (!row) throw new Error("Backup não encontrado.");
      return { url: await blobs.getUrl(str(row.blob_key)) };
    },
  }),

  restoreBackup: defineAction({
    description: "Restaura os dados a partir de um arquivo de backup JSON (somente administrador).",
    request: z.object({ token: tokenField, json: z.string().min(10).max(20_000_000) }),
    response: okResponse,
    async handler(args): Promise<Ok> {
      const user = await requireUser(args.token, ["admin"]);
      let parsed: { app?: string; tables?: Record<string, Row[]> };
      try {
        parsed = JSON.parse(args.json) as { app?: string; tables?: Record<string, Row[]> };
      } catch {
        throw new Error("Arquivo de backup inválido.");
      }
      if (parsed.app !== "SD STORED" || !parsed.tables) throw new Error("Este arquivo não é um backup da SD STORED.");
      // Backup de segurança antes de restaurar.
      await storeBackup("pre-restauracao", user.name);
      for (const table of [...BACKUP_TABLES].reverse()) {
        await run(sql.raw(`DELETE FROM ${table}`));
      }
      for (const table of BACKUP_TABLES) {
        const rows = parsed.tables[table] ?? [];
        for (const row of rows) {
          const columns = Object.keys(row).filter((c) => /^[a-z_][a-z0-9_]*$/.test(c));
          if (columns.length === 0) continue;
          const values = columns.map((c) => row[c] ?? null);
          await run(sql`INSERT INTO ${sql.raw(table)} (${sql.raw(columns.join(","))}) VALUES (${sql.join(values.map((v) => sql`${v}`), sql`, `)})`);
        }
      }
      for (const table of BACKUP_TABLES) {
        await run(sql`SELECT setval(pg_get_serial_sequence(${table}, 'id'), COALESCE((SELECT MAX(id) FROM ${sql.raw(table)}), 1), (SELECT COUNT(*) > 0 FROM ${sql.raw(table)}))`);
      }
      await run(sql`DELETE FROM sessions WHERE user_id != ${user.id}`);
      await audit(user, "restaurar_backup");
      return ok();
    },
  }),
};

export async function runScheduledBackup(): Promise<{ ok: true; created: boolean }> {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const existing = await get(sql`SELECT id FROM backups WHERE created_at >= ${startOfDay.getTime()}`);
  if (existing) return { ok: true, created: false };
  await storeBackup("automatico", "Sistema");
  return { ok: true, created: true };
}
