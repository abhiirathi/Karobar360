import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { Archivo } from "next/font/google";
import "./globals.css";
import { SITE_URL } from "@/lib/site";
import { AppSetup } from "@/components/InstallApp";
import MetaPixel from "@/components/MetaPixel";
import ChatBot from "@/components/ChatBot";
import ErrorReporter from "@/components/ErrorReporter";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";

// Website headlines (.cond in globals.css). Variable width, so one file covers the narrow cut.
const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo", display: "swap" });

const description = "Software for marble, granite and sandstone businesses: blocks at the quarry, slabs at the saw, stock and GST billing at the depot. Works online or offline on a pen drive, in Hindi and English.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Sankhya OS — software for marble, granite and natural stone businesses",
  keywords: ["marble software", "granite software", "natural stone ERP", "Kishangarh marble", "slab inventory", "block register", "stone billing software", "GST e-way bill"],
  description,
  applicationName: "Sankhya OS",
  // Link previews on WhatsApp, LinkedIn and X; the image comes from app/opengraph-image.tsx.
  openGraph: { type: "website", siteName: "Sankhya OS", title: "Sankhya OS: software for natural stone businesses", description, url: "/", locale: "en_IN" },
  twitter: { card: "summary_large_image", title: "Sankhya OS: software for natural stone businesses", description },
  // Installed on iPhone or iPad from Safari: full screen, with this name under the icon.
  appleWebApp: { capable: true, title: "Sankhya OS", statusBarStyle: "default" },
};

// Browser bar colour follows the page background in light and dark mode.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#d3d8d0" },
    { media: "(prefers-color-scheme: dark)", color: "#0d100f" },
  ],
};

const boot = `(function(){try{var d=document.documentElement;d.classList.add('js');var t=localStorage.getItem('karobar360.theme');if(t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches))d.classList.add('dark');var st=localStorage.getItem('sankhya.stone');if(st)d.setAttribute('data-stone',st);if(location.pathname.indexOf('/stone')===0){var p=localStorage.getItem('karobar360.palette')||localStorage.getItem('karobar360.palette.org')||'forest';if(p!=='forest')d.setAttribute('data-theme',p);}}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${archivo.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: boot }} />
      </head>
      <body className="min-h-screen bg-ground text-ink"><AppSetup /><MetaPixel /><ErrorReporter />{children}
        {/* WhatsApp chat bubble: shows on the public website pages only (see SHOW_ON in the component). */}
        <ChatBot />
        {/* Vercel Analytics and Speed Insights: page views and load speed on the website and installed app. Left out of the pen drive edition, which sends nothing to the cloud. */}
        {!process.env.NEXT_PUBLIC_K360_DESKTOP && <><Analytics /><SpeedInsights /></>}
      </body>
    </html>
  );
}
