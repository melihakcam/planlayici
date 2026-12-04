import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import AppShell from "@/components/AppShell";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
  variable: "--font-jakarta",
});

export const metadata: Metadata = {
  title: "Planlayıcı",
  description: "Günün planı, odak ve projeler tek yerde",
  applicationName: "Planlayıcı",
  appleWebApp: { capable: true, title: "Planlayıcı", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Boyamadan önce çalışır: koyu/açık mod ve renk teması (yanıp sönme olmaz)
const themeScript = `try{var d=document.documentElement,t=localStorage.getItem('theme'),p=localStorage.getItem('palette'),dk=t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches);if(dk)d.classList.add('dark');if(!/^(mor|okyanus|gunbatimi|orman)$/.test(p||''))p='mor';d.setAttribute('data-theme',p);var m=document.createElement('meta');m.name='theme-color';m.content=({mor:['#f8fafc','#0b1120'],okyanus:['#f4f9fc','#081420'],gunbatimi:['#fdf8f4','#190f0e'],orman:['#f4faf5','#09150f']})[p][dk?1:0];document.head.appendChild(m)}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" className={jakarta.variable} data-theme="mor" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh font-sans antialiased">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
