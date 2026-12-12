// Envio opcional do código de recuperação via Resend.
// Sem RESEND_API_KEY/RECOVERY_FROM_EMAIL, retorna false e a interface mantém
// o código visível uma única vez + botão de envio manual (mailto).
export async function sendRecoveryEmail(to: string, accountEmail: string, code: string): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RECOVERY_FROM_EMAIL;
  if (!apiKey || !from) return false;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [to],
        subject: "SD STORED — código de recuperação de senha",
        text: [
          `O código de recuperação de senha da conta ${accountEmail} é: ${code}`,
          "",
          'Use o código na tela de login, em "Esqueceu sua senha?", junto com o e-mail da conta.',
          "O código é pessoal e não deve ser compartilhado.",
        ].join("\n"),
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
