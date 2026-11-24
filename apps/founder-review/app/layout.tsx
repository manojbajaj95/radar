import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Boldcap Radar",
  description: "Research people and review the evidence behind their records.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
