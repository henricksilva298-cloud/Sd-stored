import "./globals.css";
import type { ReactNode } from "react";
import { logoUrl } from "../lib/assets";

export const metadata = {
  title: "SD STORED — Controle da Loja",
  description: "Sistema básico da SD STORED: vendas, despesas, fiado, estoque e controle do mês.",
  icons: { icon: logoUrl },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover" as const,
  colorScheme: "dark" as const,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
