import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Geist, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  display: "swap",
});

const geist = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  variable: "--font-ibm-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F7F4EE",
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: "System Sketch",
  title: {
    default: "System Sketch — A whiteboard you can walk people through",
    template: "%s — System Sketch",
  },
  description:
    "Sketch ideas, wireframes, and connected systems on a warm drafting whiteboard, practice system design with live simulations, and walk people through step by step.",
  keywords: [
    "System Sketch",
    "whiteboard",
    "system design",
    "architecture diagram",
    "guided walkthrough",
    "system design practice",
    "interactive simulator",
  ],
  openGraph: {
    type: "website",
    siteName: "System Sketch",
    locale: "en_US",
    title: "System Sketch — A whiteboard you can walk people through",
    description:
      "Sketch ideas, wireframes, and connected systems on a warm drafting whiteboard, practice system design with live simulations, and walk people through step by step.",
  },
  twitter: {
    card: "summary_large_image",
    title: "System Sketch — A whiteboard you can walk people through",
    description:
      "A drafting whiteboard with Guided Views and interactive system design practice.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${bricolage.variable} ${geist.variable} ${ibmPlexMono.variable} h-full antialiased`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var p=localStorage.getItem("ss_wb_dark_v1")||"system";var d=p==="dark"||p==="1"||(p==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light";document.documentElement.dataset.themePreference=p;}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-full bg-paper text-ink font-sans selection:bg-cobalt/15 selection:text-cobalt">
        {children}
      </body>
    </html>
  );
}
