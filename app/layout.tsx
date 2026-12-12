import "./globals.css";
import type { ReactNode } from "react";
import { logoUrl } from "../lib/assets";

export const metadata = {
  title: "SD STORED — Gestão da Loja",
  description: "Sistema de gestão comercial da SD STORED.",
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
