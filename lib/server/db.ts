import { supabaseAdmin } from "./supabase";

export type Row = Record<string, unknown>;

export interface SqlQuery { text: string; params: unknown[] }

function isSqlQuery(value: unknown): value is SqlQuery {
  return Boolean(value && typeof value === "object" && "text" in value && "params" in value);
}

/** Template SQL parametrizado; os valores viajam separados do texto. */
export function sql(strings: TemplateStringsArray, ...values: unknown[]): SqlQuery {
  let text = "";
  const params: unknown[] = [];
  strings.forEach((part, index) => {
    text += part;
    if (index >= values.length) return;
    const value = values[index];
    if (isSqlQuery(value)) {
      // Fragmento já parametrizado (ex.: sql.join): renumera os placeholders.
      const offset = params.length;
      text += value.text.replace(/\$(\d+)/g, (_m, n: string) => `$${Number(n) + offset}`);
      params.push(...value.params);
    } else {
      params.push(value ?? null);
      text += `$${params.length}`;
    }
  });
  return { text, params };
}
sql.raw = (text: string): SqlQuery => ({ text, params: [] });
sql.join = (queries: SqlQuery[], separator: SqlQuery): SqlQuery => {
  const params: unknown[] = [];
  const parts = queries.map((query) => {
    const offset = params.length;
    params.push(...query.params);
    return query.text.replace(/\$(\d+)/g, (_m, n: string) => `$${Number(n) + offset}`);
  });
  return { text: parts.join(separator.text), params };
};

export async function all(query: SqlQuery): Promise<Row[]> {
  const { data, error } = await supabaseAdmin().rpc("sd_sql", {
    query: query.text,
    params: query.params,
  });
  if (error) throw new Error(`Erro de banco de dados: ${error.message}`);
  return Array.isArray(data) ? data as Row[] : [];
}

export async function get(query: SqlQuery): Promise<Row | undefined> {
  const rows = await all(query);
  return rows[0];
}

export async function run(query: SqlQuery): Promise<Row[]> {
  return all(query);
}
