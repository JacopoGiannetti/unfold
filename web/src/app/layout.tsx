import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Unfold · Open the slide, there's a film inside",
  description: "Turn a process into an animation for PowerPoint. Turn a spreadsheet into a report that updates every month.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
