import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Founder Review · Boldcap",
  description: "Research founders and review proposed updates to Twenty.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
