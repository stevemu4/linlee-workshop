import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "林里工作坊 · 私有账号存储",
  description: "工作坊账号存储服务。",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="antialiased">{children}</body>
    </html>
  );
}
