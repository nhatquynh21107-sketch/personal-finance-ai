import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin", "vietnamese"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "FinAgent AI — Phân tích & Quản lý Tài chính Cá nhân",
  description:
    "Hệ thống phân tích, quản lý thu chi cá nhân, theo dõi thị trường tài chính và trợ lý AI Agent theo kiến trúc Plan-and-Solve.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={inter.variable}>
      <body className="min-h-screen bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}
