import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MIMOS Reliability Lab – LMS",
  description: "Laboratory Management System – MIMOS Internal Use Only",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-MY">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
