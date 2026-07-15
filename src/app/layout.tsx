import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { InstallPromptBanner } from "@/components/InstallPromptBanner";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "SheetVision — Google Sheet Dashboard",
  description:
    "Ubah Google Sheet menjadi dashboard interaktif dengan grafik otomatis dan AI assistant",
  manifest: "/manifest.webmanifest",
  applicationName: "SheetVision",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "SheetVision",
  },
  icons: {
    icon: "/icons/icon.svg",
    apple: "/icons/icon.svg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#4f46e5",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-slate-100 text-slate-900 antialiased">
        {children}
        <ServiceWorkerRegister />
        <InstallPromptBanner />
      </body>
    </html>
  );
}
