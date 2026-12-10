import type { Metadata } from "next";
import Providers from "./providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Booking Barbershop",
  description: "Pesan layanan barbershop dan pilih jadwal kapster",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className="h-full">
      <body className="min-h-full"><Providers>{children}</Providers></body>
    </html>
  );
}
