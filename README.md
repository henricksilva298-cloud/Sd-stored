# SD STORED — Sistema de Gestão

Aplicação standalone em Next.js + Supabase para a loja SD STORED.

## Configuração

1. Execute `supabase-schema.sql` (neste repositório) ou `~/workspace/sd-stored-supabase-schema.sql` no SQL Editor do projeto Supabase `sd-stored`.
2. Configure na Vercel (Production, Preview e Development, conforme necessário):
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY` (somente no servidor; nunca exponha no cliente)
   - `CRON_SECRET` (recomendado para o backup automático diário)
   - Opcional para e-mail automático de recuperação: `RESEND_API_KEY` e `RECOVERY_FROM_EMAIL`
3. Faça o deploy. No primeiro acesso, use **Primeiro acesso do administrador** com `Sd@gmail.com` para criar a senha; em seguida o termo de uso aparece uma única vez.

Sem provedor de e-mail configurado, o código de recuperação continua sendo gerado e exibido uma única vez em Configurações, com botão para enviar manualmente para `Henricksilva298@gmail.com`.

Fotos de produtos, comprovantes de despesas e backups ficam no bucket privado `sd-stored-files` do Supabase Storage, acessado somente pelo servidor com URLs assinadas temporárias.
