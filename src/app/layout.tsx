import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "SIET | Department Management System", description: "CSE department academic and administrative workspace", robots: { index: false, follow: false } };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
