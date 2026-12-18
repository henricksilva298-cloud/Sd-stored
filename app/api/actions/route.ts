import { NextResponse } from "next/server";
import { dispatch, SESSION_COOKIE } from "../../../lib/server/actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function cookieValue(request: Request, name: string): string | null {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | { action?: string; args?: Record<string, unknown> }
      | null;
    const { result, setSessionToken, clearSession } = await dispatch(
      body?.action ?? "",
      body?.args ?? {},
      cookieValue(request, SESSION_COOKIE),
    );
    const response = NextResponse.json({ result });
    if (setSessionToken) {
      response.cookies.set(SESSION_COOKIE, setSessionToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 90 * 24 * 60 * 60,
      });
    }
    if (clearSession) {
      response.cookies.set(SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
    }
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível concluir a operação.";
    const status = /faça login/i.test(message)
      ? 401
      : /variáveis de ambiente|supabase/i.test(message)
        ? 503
        : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
