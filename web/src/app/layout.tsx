import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Unfold · Documenti che si spiegano da soli",
  description: "Trasforma PDF, presentazioni e testi in dashboard HTML animate, con il tuo brand.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="it">
      <body>{children}</body>
    </html>
  );
}
