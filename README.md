# SD STORED Básico

Versão básica e simples do sistema da SD STORED: vendas, despesas, fiado
(cobranças e clientes), estoque com foto e controle do mês.
Next.js + Supabase (mesmo projeto do sistema completo, tabelas `sd_basico_*`).

## Publicação (Vercel)
- Projeto existente: `sd-stored` (https://sd-stored.vercel.app)
- Variáveis já configuradas: `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`
- As tabelas são criadas sozinhas na primeira chamada (idempotente, via
  função `public.sd_sql` já existente). `supabase-schema.sql` é o registro
  do schema, para rodar manualmente no SQL Editor se preferir.
- Começa zerado, sem dados fictícios. Login único da loja (e-mail e senha
  definidos pelo Karlos; a senha fica só como hash no servidor).

## Desenvolvimento
```bash
npm install
npm run dev
```
