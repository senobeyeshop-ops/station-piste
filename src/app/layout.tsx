import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ServiceWorker } from "@/components/offline/ServiceWorker";

export const metadata: Metadata = {
  title: "Station Piste",
  description: "Gestion de station-service : piste, caisse, cuves",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Station Piste", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#1d4ed8",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
