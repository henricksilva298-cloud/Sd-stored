import { NextResponse } from "next/server";
import { Actions } from "../../../lib/server/actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null) as { action?: string; args?: unknown } | null;
    const actionName = body?.action ?? "";
    const action = (Actions as Record<string, { request: { parse: (v: unknown) => unknown }; handler: (args: never) => Promise<unknown> }>)[actionName];
    if (!action) {
      return NextResponse.json({ error: "Operação não encontrada." }, { status: 404 });
    }
    const args = action.request.parse(body?.args ?? {});
    const result = await action.handler(args as never);
    return NextResponse.json({ result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível concluir a operação.";
    const status = /variáveis de ambiente|supabase/i.test(message) ? 503 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
