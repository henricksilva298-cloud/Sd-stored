import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
BarChart3, Bell, Boxes, CalendarClock, ClipboardList, Crown, Eye, EyeOff,
FileBarChart, HandCoins, Headset, LayoutDashboard, Lock, LogOut, Mail, Menu,
Package, RefreshCcw, Search, Settings as SettingsIcon, ShieldCheck, ShoppingCart,
Truck, Users, Wallet, X, Zap,
} from "lucide-react";
import { api } from "./api";
import { NotifyCtx } from "./components";
import type { User, ViewProps } from "./common";
import { Dashboard, Debts, Installments, Sales } from "./views-sales";
import { Customers, Expenses, Finance, Stock } from "./views-store";
import {
buildNotifications, CashRegister, Exchanges, Notifications, Reports, Settings,
Suppliers, TermsText, Users as UsersView,
} from "./views-admin";
import { s } from "./lib";
import { logoUrl } from "../lib/assets";
import { greetingUrl } from "../lib/assets";


interface Session { token: string; user: User; termsAccepted: boolean; termsVersion: string }

const NAV: { key: string; label: string; icon: ReactNode; roles?: string[] }[] = [
  { key: "dashboard", label: "Dashboard", icon: <LayoutDashboard size={19} /> },
  { key: "vendas", label: "Vendas", icon: <ShoppingCart size={19} /> },
  { key: "fiado", label: "Fiado", icon: <HandCoins size={19} /> },
  { key: "parcelas", label: "Parcelamentos", icon: <CalendarClock size={19} /> },
  { key: "estoque", label: "Produtos e estoque", icon: <Boxes size={19} /> },
  { key: "clientes", label: "Clientes", icon: <Users size={19} /> },
  { key: "despesas", label: "Despesas", icon: <Wallet size={19} />, roles: ["admin", "gerente"] },
  { key: "financeiro", label: "Financeiro e metas", icon: <BarChart3 size={19} />, roles: ["admin", "gerente"] },
  { key: "fornecedores", label: "Fornecedores", icon: <Truck size={19} />, roles: ["admin", "gerente"] },
  { key: "trocas", label: "Trocas e devoluções", icon: <RefreshCcw size={19} /> },
  { key: "caixa", label: "Caixa", icon: <ClipboardList size={19} />, roles: ["admin", "gerente"] },
  { key: "relatorios", label: "Relatórios", icon: <FileBarChart size={19} />, roles: ["admin", "gerente"] },
  { key: "notificacoes", label: "Notificações", icon: <Bell size={19} /> },
  { key: "funcionarios", label: "Funcionários", icon: <ShieldCheck size={19} />, roles: ["admin"] },
  { key: "configuracoes", label: "Configurações", icon: <SettingsIcon size={19} /> },
];

function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem("sd-stored-session") ?? sessionStorage.getItem("sd-stored-session");
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

/** Grava a sessão em um único lugar, sem deixar cópia antiga no outro. */
function persistSession(next: Session, remember?: boolean) {
  const keepLocal = remember ?? Boolean(localStorage.getItem("sd-stored-session"));
  localStorage.removeItem("sd-stored-session");
  sessionStorage.removeItem("sd-stored-session");
  (keepLocal ? localStorage : sessionStorage).setItem("sd-stored-session", JSON.stringify(next));
}

export function App() {
  const [session, setSession] = useState<Session | null>(loadSession);
  const greetingRef = useRef<HTMLAudioElement | null>(null);
  // Voz de boas-vindas ao fazer login: "Olá, futuro milionário!"
  // O elemento fica na raiz do app para a fala não ser cortada quando a
  // tela troca do login para o painel.
  const playGreeting = useCallback(() => {
    const audio = greetingRef.current;
    if (!audio) return;
    audio.currentTime = 0;
    void audio.play().catch(() => { /* navegador bloqueou; login segue normal */ });
  }, []);
  const [toast, setToast] = useState<{ message: string; kind: "success" | "error" } | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const notify = useCallback((message: string, kind: "success" | "error" = "success") => {
    setToast({ message, kind });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  const logout = useCallback(async () => {
    if (session) {
      try { await api.logout({ token: session.token }); } catch { /* sessão já encerrada */ }
    }
    localStorage.removeItem("sd-stored-session");
    sessionStorage.removeItem("sd-stored-session");
    setSession(null);
  }, [session]);

  // Encerra a sessão após 30 minutos de inatividade (o servidor também valida).
  useEffect(() => {
    if (!session) return;
    let timer = window.setTimeout(() => { void logout(); notify("Sessão encerrada por inatividade.", "error"); }, 30 * 60 * 1000);
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { void logout(); notify("Sessão encerrada por inatividade.", "error"); }, 30 * 60 * 1000);
    };
    const events = ["pointerdown", "keydown", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, reset));
    return () => {
      window.clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [session, logout, notify]);

  return (
    <NotifyCtx.Provider value={notify}>
      <audio ref={greetingRef} src={greetingUrl} preload="auto" aria-hidden />
      {!session ? (
        <LoginScreen onLogin={(next, remember) => {
          playGreeting();
          persistSession(next, remember);
          setSession(next);
        }} />
      ) : !session.termsAccepted ? (
        // O termo aparece uma única vez: antes de mostrar, confere no
        // servidor se o aceite já está salvo (ele fica nas Configurações).
        // Assim, uma sessão antiga guardada no aparelho nunca faz o termo
        // aparecer de novo depois de aceito.
        <TermsCheck session={session}
          onAlreadyAccepted={() => {
            const next = { ...session, termsAccepted: true };
            persistSession(next);
            setSession(next);
          }}
          onAccept={() => {
            const next = { ...session, termsAccepted: true };
            persistSession(next);
            setSession(next);
          }}
          onLogout={() => void logout()} />
      ) : (
        <Shell session={session} onLogout={() => void logout()} onSessionExpired={() => {
          localStorage.removeItem("sd-stored-session");
          sessionStorage.removeItem("sd-stored-session");
          setSession(null);
        }} />
      )}
      {toast && (
        <div role="status" className={`fixed inset-x-4 bottom-safe-offset-4 z-[60] mx-auto max-w-md rounded-xl border px-4 py-3 text-center text-sm font-bold shadow-2xl sm:inset-x-auto sm:right-6 sm:mx-0 ${
          toast.kind === "success"
            ? "border-emerald-500/50 bg-[#06281a] text-emerald-200"
            : "border-red-500/50 bg-[#2b0d12] text-red-200"}`}>
          {toast.message}
        </div>
      )}
    </NotifyCtx.Provider>
  );
}

/** Cenário LED azul: grade, trilhas, linhas de luz atravessando a tela e nós pulsantes. */
function LedBackdrop() {
  const linesX: CSSProperties[] = [
    { "--pos": "11%", "--w": "44vw", "--dur": "7s", "--delay": "0s" },
    { "--pos": "23%", "--w": "32vw", "--dur": "9.5s", "--delay": "2.4s", "--peak": ".75" },
    { "--pos": "45%", "--w": "52vw", "--dur": "6.5s", "--delay": "1.2s" },
    { "--pos": "67%", "--w": "36vw", "--dur": "10s", "--delay": "3.6s", "--peak": ".8" },
    { "--pos": "83%", "--w": "46vw", "--dur": "7.8s", "--delay": ".7s" },
    { "--pos": "93%", "--w": "30vw", "--dur": "11s", "--delay": "4.8s", "--peak": ".6" },
  ] as unknown as CSSProperties[];
  const linesY: CSSProperties[] = [
    { "--pos": "7%", "--w": "42vh", "--dur": "9s", "--delay": "1.5s", "--peak": ".8" },
    { "--pos": "52%", "--w": "34vh", "--dur": "12s", "--delay": "5s", "--peak": ".45" },
    { "--pos": "91%", "--w": "48vh", "--dur": "8.2s", "--delay": ".4s" },
  ] as unknown as CSSProperties[];
  const nodes: CSSProperties[] = [
    { "--x": "7%", "--y": "23%", "--delay": "0s" },
    { "--x": "91%", "--y": "45%", "--delay": "1.1s" },
    { "--x": "52%", "--y": "83%", "--delay": "2s" },
    { "--x": "7%", "--y": "67%", "--delay": ".6s" },
    { "--x": "91%", "--y": "11%", "--delay": "1.7s" },
  ] as unknown as CSSProperties[];
  return (
    <div aria-hidden className="led-backdrop">
      <div className="led-orb -left-40 top-0 h-[480px] w-[480px] bg-[#0a84ff]/20 blur-[130px]" />
      <div className="led-orb -right-32 bottom-0 h-[420px] w-[420px] bg-[#0a4dff]/15 blur-[120px]" style={{ animationDelay: "2s" }} />
      <div className="led-grid" />
      <div className="led-beam" />
      {["11%", "23%", "45%", "67%", "83%", "93%"].map((pos) => (
        <span key={`rail-x-${pos}`} className="led-rail-x" style={{ "--pos": pos } as unknown as CSSProperties} />
      ))}
      {["7%", "52%", "91%"].map((pos) => (
        <span key={`rail-y-${pos}`} className="led-rail-y" style={{ "--pos": pos } as unknown as CSSProperties} />
      ))}
      {linesX.map((style, i) => <span key={`line-x-${i}`} className="led-line-x" style={style} />)}
      {linesY.map((style, i) => <span key={`line-y-${i}`} className="led-line-y" style={style} />)}
      {nodes.map((style, i) => <span key={`node-${i}`} className="led-node" style={style} />)}
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#22d3ee]/70 to-transparent" />
    </div>
  );
}

function LoginScreen({ onLogin }: { onLogin: (session: Session, remember: boolean) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [recovering, setRecovering] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [recoveryDone, setRecoveryDone] = useState(false);
  const [settingUp, setSettingUp] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState("");

  const login = useMutation({
    mutationFn: () => api.login({ email, password, remember }),
    onSuccess: (result) => onLogin(
      { token: result.token, user: result.user, termsAccepted: result.termsAccepted, termsVersion: result.termsVersion },
      remember,
    ),
    onError: (e: unknown) => setError(e instanceof Error ? e.message : "Não foi possível entrar. Tente novamente."),
  });
  const setup = useMutation({
    mutationFn: () => api.setupAdmin({ email, password, remember }),
    onSuccess: (result) => onLogin(
      { token: result.token, user: result.user, termsAccepted: result.termsAccepted, termsVersion: result.termsVersion },
      remember,
    ),
    onError: (e: unknown) => setError(e instanceof Error ? e.message : "Não foi possível criar a senha. Tente novamente."),
  });
  const recover = useMutation({
    mutationFn: () => api.recoverPassword({ email, code: recoveryCode, newPassword }),
    onSuccess: () => { setRecoveryDone(true); setRecovering(false); setError(""); },
    onError: (e: unknown) => setError(e instanceof Error ? e.message : "Não foi possível redefinir a senha."),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!email.trim() || !password) { setError("Informe o e-mail e a senha para entrar."); return; }
    login.mutate();
  }

  return (
    <main className="relative min-h-dvh overflow-hidden bg-[#04060c]">
      <LedBackdrop />
      <div className="relative mx-auto grid min-h-dvh w-full max-w-6xl items-center gap-10 px-5 py-10 lg:grid-cols-2">
        <section className="fade-up text-center lg:text-left">
          <span className="led-logo mx-auto block h-44 w-44 sm:h-56 sm:w-56 lg:mx-0">
            <img src={logoUrl} alt="Logo SD STORED" className="relative z-[1] h-full w-full rounded-full object-cover" />
          </span>
          <p className="mt-7 text-lg font-semibold text-white">
            Tecnologia, estilo e praticidade<br />
            <span className="font-display font-extrabold italic text-[var(--accent2)]">em um só lugar.</span>
          </p>
          <div aria-hidden className="mx-auto mt-5 h-[2px] w-44 rounded-full bg-gradient-to-r from-transparent via-[#22d3ee] to-transparent shadow-[0_0_14px_rgba(34,211,238,.8)] lg:mx-0" />
          <ul className="mx-auto mt-8 grid max-w-md grid-cols-3 gap-3 text-center lg:mx-0">
            {[
              { icon: <ShieldCheck size={22} />, label: "Compra Segura" },
              { icon: <Zap size={22} />, label: "Acesso Rápido" },
              { icon: <Headset size={22} />, label: "Suporte Especializado" },
            ].map((item) => (
              <li key={item.label} className="flex flex-col items-center gap-1.5 text-xs font-bold text-[#c4cede]">
                <span className="text-[var(--accent2)]">{item.icon}</span>{item.label}
              </li>
            ))}
          </ul>
        </section>

        <section className="panel panel-glow led-panel fade-up mx-auto w-full max-w-md p-6 sm:p-8">
          <h1 className="font-display text-center text-2xl font-extrabold">Bem-vindo de volta!</h1>
          <p className="mt-1 text-center text-sm text-[var(--dim)]">Faça login para acessar seu painel</p>
          <div aria-hidden className="mx-auto mt-4 h-[2px] w-24 rounded-full bg-gradient-to-r from-transparent via-[#22d3ee] to-transparent shadow-[0_0_12px_rgba(34,211,238,.85)]" />

          {recoveryDone && (
            <p className="mt-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-center text-sm font-bold text-emerald-200">
              Senha redefinida. Entre com a nova senha.
            </p>
          )}
          {error && (
            <p role="alert" className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-center text-sm font-bold text-red-200">
              {error}
            </p>
          )}

          {settingUp ? (
            <form className="mt-6 space-y-4" onSubmit={(e) => {
              e.preventDefault();
              setError("");
              if (!email.trim()) { setError("Informe o e-mail do administrador (Sd@gmail.com)."); return; }
              if (password.length < 6) { setError("Crie uma senha com pelo menos 6 caracteres."); return; }
              if (password !== confirmPassword) { setError("As senhas não conferem. Digite a mesma senha nos dois campos."); return; }
              setup.mutate();
            }}>
              <p className="text-sm text-[var(--dim)]">
                Primeiro acesso do administrador: confirme o e-mail <strong className="text-white">Sd@gmail.com</strong> e
                crie a senha de acesso. Depois disso, o termo de uso aparece uma única vez.
              </p>
              <div className="relative">
                <Mail size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
                <input className="input !pl-11" type="email" value={email} autoComplete="username"
                  onChange={(e) => setEmail(e.target.value)} placeholder="E-mail do administrador" aria-label="E-mail do administrador" />
              </div>
              <div className="relative">
                <Lock size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
                <input className="input !pl-11 !pr-11" type={showPassword ? "text" : "password"} value={password}
                  autoComplete="new-password" onChange={(e) => setPassword(e.target.value)}
                  placeholder="Crie sua senha" aria-label="Crie sua senha" />
                <button type="button" aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center text-[var(--dim)]"
                  onClick={() => setShowPassword((v) => !v)}>
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <input className="input" type={showPassword ? "text" : "password"} value={confirmPassword}
                autoComplete="new-password" onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirme a senha" aria-label="Confirme a senha" />
              <button type="submit" className="btn-primary w-full !min-h-12 text-base" disabled={setup.isPending}>
                {setup.isPending ? "Criando senha…" : "Criar senha e entrar"}
              </button>
              <button type="button" className="w-full text-center text-sm font-bold text-[var(--accent2)]"
                onClick={() => { setSettingUp(false); setError(""); }}>
                Voltar para o login
              </button>
            </form>
          ) : !recovering ? (
            <form onSubmit={submit} className="mt-6 space-y-4">
              <div className="relative">
                <Mail size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
                <input className="input !pl-11" type="email" value={email} autoComplete="username"
                  onChange={(e) => setEmail(e.target.value)} placeholder="E-mail" aria-label="E-mail" />
              </div>
              <div className="relative">
                <Lock size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
                <input className="input !pl-11 !pr-11" type={showPassword ? "text" : "password"} value={password}
                  autoComplete="current-password" onChange={(e) => setPassword(e.target.value)}
                  placeholder="Senha" aria-label="Senha" />
                <button type="button" aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center text-[var(--dim)]"
                  onClick={() => setShowPassword((v) => !v)}>
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <div className="flex items-center justify-between text-sm">
                <label className="flex cursor-pointer items-center gap-2 font-semibold">
                  <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)}
                    className="h-5 w-5 accent-[#0a84ff]" />
                  Lembrar-me
                </label>
                <button type="button" className="font-bold text-[var(--accent2)]" onClick={() => { setRecovering(true); setError(""); }}>
                  Esqueceu sua senha?
                </button>
              </div>
              <button type="submit" className="btn-primary w-full !min-h-12 text-base" disabled={login.isPending}>
                {login.isPending ? "Entrando…" : "Entrar"}
              </button>
              <p className="pt-1 text-center text-sm text-[var(--dim)]">
                Acesso restrito à equipe da SD STORED.<br />Não tem uma conta? Fale com o administrador da loja.
              </p>
              <button type="button" className="w-full text-center text-sm font-bold text-[var(--accent2)]"
                onClick={() => { setSettingUp(true); setRecovering(false); setError(""); if (!email) setEmail("Sd@gmail.com"); }}>
                Primeiro acesso do administrador
              </button>
            </form>
          ) : (
            <form className="mt-6 space-y-4" onSubmit={(e) => {
              e.preventDefault();
              setError("");
              if (!email.trim() || !recoveryCode.trim() || newPassword.length < 6) {
                setError("Informe o e-mail, o código de recuperação e uma nova senha com pelo menos 6 caracteres.");
                return;
              }
              recover.mutate();
            }}>
              <p className="text-sm text-[var(--dim)]">
                Use o código de recuperação gerado em Configurações — ele é destinado a
                Henricksilva298@gmail.com. Se você não tiver o código, peça ao administrador
                para redefinir sua senha em Funcionários.
              </p>
              <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                placeholder="E-mail" aria-label="E-mail" autoComplete="username" />
              <input className="input" value={recoveryCode} onChange={(e) => setRecoveryCode(e.target.value)}
                placeholder="Código de recuperação" aria-label="Código de recuperação" />
              <input className="input" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Nova senha" aria-label="Nova senha" autoComplete="new-password" />
              <button type="submit" className="btn-primary w-full !min-h-12" disabled={recover.isPending}>
                {recover.isPending ? "Redefinindo…" : "Redefinir senha"}
              </button>
              <button type="button" className="w-full text-center text-sm font-bold text-[var(--accent2)]"
                onClick={() => { setRecovering(false); setError(""); }}>
                Voltar para o login
              </button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}

function TermsCheck({ session, onAlreadyAccepted, onAccept, onLogout }: {
  session: Session; onAlreadyAccepted: () => void; onAccept: () => void; onLogout: () => void;
}) {
  const state = useQuery({
    queryKey: ["state"],
    queryFn: () => api.getState({ token: session.token }),
    retry: false,
  });
  const alreadyAccepted = state.data?.termsAccepted === true;
  useEffect(() => {
    if (alreadyAccepted) onAlreadyAccepted();
  }, [alreadyAccepted, onAlreadyAccepted]);
  if (state.isPending || alreadyAccepted) {
    return (
      <main className="relative flex min-h-dvh flex-col items-center justify-center gap-4 overflow-hidden px-4 text-center">
        <LedBackdrop />
        <span className="led-logo relative block h-20 w-20">
          <img src={logoUrl} alt="SD STORED" className="relative z-[1] h-full w-full rounded-full object-cover" />
        </span>
        <p className="relative font-semibold text-[var(--dim)]">Carregando o sistema…</p>
      </main>
    );
  }
  if (state.isError) {
    // Sem confirmar no servidor, o termo NÃO é exibido: assim ele nunca
    // reaparece por engano (ex.: falha de conexão) depois de já aceito.
    return (
      <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4">
        <LedBackdrop />
        <section className="panel panel-glow led-panel relative w-full max-w-md p-6 text-center">
          <p className="font-display text-lg font-bold">Não foi possível confirmar seu acesso</p>
          <p className="mt-2 text-sm text-[var(--dim)]">
            Verifique sua conexão e tente novamente. Seu aceite do termo, se já registrado,
            continua salvo e o termo não será exibido de novo.
          </p>
          <button type="button" className="btn-primary mt-5 w-full" onClick={() => void state.refetch()}>
            Tentar novamente
          </button>
          <button type="button" className="mt-3 w-full text-center text-sm font-bold text-[var(--dim)]" onClick={onLogout}>
            Sair
          </button>
        </section>
      </main>
    );
  }
  return <TermsGate session={session} onAccept={onAccept} onLogout={onLogout} />;
}

function TermsGate({ session, onAccept, onLogout }: { session: Session; onAccept: () => void; onLogout: () => void }) {
  const [error, setError] = useState("");
  const accept = useMutation({
    mutationFn: () => api.acceptTerms({ token: session.token }),
    onSuccess: onAccept,
    onError: (e: unknown) => setError(e instanceof Error ? e.message : "Não foi possível registrar o aceite."),
  });
  return (
    <main className="relative min-h-dvh overflow-hidden bg-[#04060c]">
      <LedBackdrop />
      <div className="relative mx-auto w-full max-w-3xl px-4 py-8">
        <div className="mb-5 flex items-center gap-4">
          <span className="led-logo block h-14 w-14 shrink-0">
            <img src={logoUrl} alt="SD STORED" className="relative z-[1] h-full w-full rounded-full object-cover" />
          </span>
          <div>
            <p className="font-display text-lg font-extrabold">Primeiro acesso</p>
            <p className="text-sm text-[var(--dim)]">
              Leia e aceite para entrar. Este termo aparece somente uma vez: depois do aceite,
              ele fica salvo nas Configurações do sistema e não aparece mais (versão {session.termsVersion}).
            </p>
          </div>
        </div>
        <section className="panel panel-glow led-panel max-h-[58dvh] overflow-y-auto p-5 sm:p-7">
          <TermsText />
        </section>
        {error && <p role="alert" className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-center text-sm font-bold text-red-200">{error}</p>}
        <button type="button" className="btn-primary mt-5 w-full !min-h-12 text-base" disabled={accept.isPending}
          onClick={() => accept.mutate()}>
          {accept.isPending ? "Registrando aceite…" : "LI E ACEITO OS TERMOS DE USO E RESPONSABILIDADE"}
        </button>
        <button type="button" className="mt-3 w-full text-center text-sm font-bold text-[var(--dim)]" onClick={onLogout}>
          Sair sem aceitar
        </button>
      </div>
    </main>
  );
}

function Shell({ session, onLogout, onSessionExpired }: {
  session: Session; onLogout: () => void; onSessionExpired: () => void;
}) {
  const [view, setView] = useState("dashboard");
  const [menuOpen, setMenuOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");
  const queryClient = useQueryClient();

  const state = useQuery({
    queryKey: ["state"],
    queryFn: () => api.getState({ token: session.token }),
    retry: false,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (state.isError) {
      const message = state.error instanceof Error ? state.error.message : "";
      if (/sessão|inatividade|inativo/i.test(message)) onSessionExpired();
    }
  }, [state.isError, state.error, onSessionExpired]);

  const data = state.data?.data ?? {};
  const fileUrls = state.data?.fileUrls ?? {};
  const user = state.data?.user ?? session.user;
  const nav = NAV.filter((item) => !item.roles || item.roles.includes(user.role));
  const notifications = useMemo(() => buildNotifications(data), [data]);
  const readKeys = new Set((data.notificationReads ?? []).map((r: Record<string, unknown>) => s(r.notif_key)));
  const unreadCount = notifications.filter((item) => !readKeys.has(item.key)).length;

  const searchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (q.length < 2) return [];
    const results: { label: string; sub: string; view: string }[] = [];
    for (const c of data.customers ?? []) {
      if (`${s(c.name)} ${s(c.cpf)} ${s(c.whatsapp)}`.toLowerCase().includes(q)) {
        results.push({ label: s(c.name), sub: "Cliente", view: "clientes" });
      }
    }
    for (const p of data.products ?? []) {
      if (`${s(p.name)} ${s(p.code)}`.toLowerCase().includes(q)) {
        results.push({ label: s(p.name), sub: "Produto / estoque", view: "estoque" });
      }
    }
    for (const v of data.sales ?? []) {
      if (`${String(v.id)} ${s(v.customer_name)}`.toLowerCase().includes(q)) {
        results.push({ label: `Venda #${String(v.id)} — ${s(v.customer_name)}`, sub: "Venda", view: "vendas" });
      }
    }
    for (const d of data.debts ?? []) {
      if (`${s(d.customer_name)} ${s(d.items_text)}`.toLowerCase().includes(q)) {
        results.push({ label: `${s(d.customer_name)} — ${s(d.items_text)}`, sub: "Fiado", view: "fiado" });
      }
    }
    return results.slice(0, 8);
  }, [data, globalSearch]);

  const go = useCallback((next: string) => {
    setView(next);
    setMenuOpen(false);
    setGlobalSearch("");
    window.scrollTo({ top: 0 });
  }, []);

  const props: ViewProps = { data, fileUrls, token: session.token, user, go };
  const roleLabel = user.role === "admin" ? "Administrador" : user.role === "gerente" ? "Gerente" : "Vendedor";
  const bottomNav = ["dashboard", "vendas", "fiado", "estoque", "clientes"]
    .map((key) => nav.find((item) => item.key === key))
    .filter((item): item is (typeof NAV)[number] => Boolean(item));

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-2 py-1">
        <span className="led-logo block h-14 w-14 shrink-0">
          <img src={logoUrl} alt="SD STORED" className="relative z-[1] h-full w-full rounded-full object-cover" />
        </span>
        <div>
          <p className="font-display text-lg font-extrabold leading-none">SD <span className="text-[var(--accent2)]">STORED</span></p>
          <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-[var(--dim)]">
            <Crown size={12} className="text-amber-400" /> Gestão da loja
          </p>
        </div>
      </div>
      <nav className="mt-5 flex-1 space-y-1 overflow-y-auto pr-1" aria-label="Menu principal">
        {nav.map((item) => (
          <button key={item.key} type="button" className="nav-item" data-active={view === item.key}
            onClick={() => go(item.key)}>
            {item.icon}
            <span className="flex-1">{item.label}</span>
            {item.key === "notificacoes" && unreadCount > 0 && (
              <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-red-500 px-1.5 text-xs font-extrabold text-white">
                {unreadCount}
              </span>
            )}
          </button>
        ))}
      </nav>
      <div className="mt-4 overflow-hidden rounded-xl border border-[rgba(10,132,255,.35)] bg-gradient-to-br from-[#071426] to-[#0a1f3d] p-4">
        <p className="font-display flex items-center gap-1.5 font-extrabold">
          SD STORED <Crown size={15} className="text-amber-400" />
        </p>
        <p className="mt-1 text-xs text-[#c4cede]">Sua loja, ainda mais no controle.</p>
      </div>
      <div className="mt-4 flex items-center gap-3 border-t border-[var(--border)] pt-4">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[rgba(10,132,255,.18)] font-display font-extrabold text-[var(--accent2)]">
          {user.name.trim().charAt(0).toUpperCase() || "S"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold">{user.name}</p>
          <p className="truncate text-xs text-[var(--dim)]">{roleLabel} · SD Stored</p>
        </div>
        <button type="button" aria-label="Sair do sistema" className="btn-ghost !min-h-9 !px-2.5" onClick={onLogout}>
          <LogOut size={16} />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-[#05070d]">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-72 border-r border-[var(--border)] bg-[#070b14] p-4 lg:block">
        {sidebar}
        <span aria-hidden className="led-track-y" />
      </aside>

      {menuOpen && (
        <div className="no-print fixed inset-0 z-40 bg-black/70 backdrop-blur-sm lg:hidden" role="dialog" aria-label="Menu">
          <div className="relative h-full w-[86%] max-w-xs overflow-y-auto border-r border-[var(--border)] bg-[#070b14] p-4 pb-safe">
            <span aria-hidden className="led-track-y" />
            <div className="mb-3 flex justify-end">
              <button type="button" aria-label="Fechar menu" className="btn-ghost !min-h-9 !px-2.5" onClick={() => setMenuOpen(false)}>
                <X size={17} />
              </button>
            </div>
            {sidebar}
          </div>
        </div>
      )}

      <div className="lg:pl-72">
        <header className="no-print sticky top-0 z-20 border-b border-[var(--border)] bg-[#05070d]/92 pt-safe backdrop-blur">
          <span aria-hidden className="led-track-x" />
          <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
            <button type="button" aria-label="Abrir menu" className="btn-ghost !px-2.5 lg:hidden" onClick={() => setMenuOpen(true)}>
              <Menu size={19} />
            </button>
            <img src={logoUrl} alt="SD STORED" className="h-10 w-10 rounded-full object-cover lg:hidden" />
            <div className="relative min-w-0 flex-1">
              <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
              <input className="input !min-h-10 !rounded-full !pl-10" value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Buscar produto, cliente ou venda…" aria-label="Pesquisa global" />
              {searchResults.length > 0 && (
                <ul className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-xl border border-[var(--border)] bg-[#0b0f1a] shadow-2xl">
                  {searchResults.map((result, i) => (
                    <li key={i}>
                      <button type="button" className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-white/[.05]"
                        onClick={() => go(result.view)}>
                        <span className="min-w-0 truncate font-semibold">{result.label}</span>
                        <span className="shrink-0 text-xs font-bold text-[var(--accent2)]">{result.sub}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <button type="button" aria-label={`Notificações${unreadCount ? ` (${unreadCount} não lidas)` : ""}`}
              className="btn-ghost relative !px-2.5" onClick={() => go("notificacoes")}>
              <Bell size={19} />
              {unreadCount > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-extrabold text-white">
                  {unreadCount}
                </span>
              )}
            </button>
            <div className="hidden items-center gap-2.5 sm:flex">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[rgba(10,132,255,.18)] font-display font-extrabold text-[var(--accent2)]">
                {user.name.trim().charAt(0).toUpperCase() || "S"}
              </span>
              <span className="hidden xl:block">
                <span className="block text-sm font-bold leading-tight">{user.name}</span>
                <span className="block text-xs text-[var(--dim)]">{roleLabel}</span>
              </span>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl px-4 pb-28 pt-5 sm:px-6 lg:pb-10">
          {state.isPending ? (
            <div className="flex flex-col items-center gap-4 py-24 text-center">
              <img src={logoUrl} alt="SD STORED" className="h-20 w-20 animate-pulse rounded-full object-cover" />
              <p className="font-semibold text-[var(--dim)]">Carregando os dados da loja…</p>
            </div>
          ) : state.isError ? (
            <section className="panel mx-auto max-w-md p-6 text-center">
              <p className="font-display text-lg font-bold">Não foi possível carregar</p>
              <p className="mt-2 text-sm text-[var(--dim)]">
                {state.error instanceof Error ? state.error.message : "Verifique sua conexão e tente novamente."}
              </p>
              <button type="button" className="btn-primary mt-4"
                onClick={() => void queryClient.invalidateQueries({ queryKey: ["state"] })}>
                Tentar novamente
              </button>
            </section>
          ) : (
            <>
              {view === "dashboard" && <Dashboard {...props} />}
              {view === "vendas" && <Sales {...props} />}
              {view === "fiado" && <Debts {...props} />}
              {view === "parcelas" && <Installments {...props} />}
              {view === "estoque" && <Stock {...props} />}
              {view === "clientes" && <Customers {...props} />}
              {view === "despesas" && <Expenses {...props} />}
              {view === "financeiro" && <Finance {...props} />}
              {view === "fornecedores" && <Suppliers {...props} />}
              {view === "trocas" && <Exchanges {...props} />}
              {view === "caixa" && <CashRegister {...props} />}
              {view === "relatorios" && <Reports {...props} />}
              {view === "notificacoes" && <Notifications {...props} />}
              {view === "funcionarios" && <UsersView {...props} />}
              {view === "configuracoes" && <Settings {...props} />}
            </>
          )}
        </main>
      </div>

      <nav aria-label="Navegação rápida"
        className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[#070b14]/96 pb-safe backdrop-blur lg:hidden">
        <span aria-hidden className="led-track-x led-track-x--top" />
        <div className="grid grid-cols-5">
          {bottomNav.map((item) => (
            <button key={item.key} type="button" onClick={() => go(item.key)}
              aria-current={view === item.key ? "page" : undefined}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-bold ${
                view === item.key ? "text-[var(--accent2)]" : "text-[var(--dim)]"}`}>
              {item.icon}
              {item.label.replace("Produtos e estoque", "Estoque")}
            </button>
          ))}
        </div>
      </nav>
      <span className="hidden"><Package size={1} /></span>
    </div>
  );
}
