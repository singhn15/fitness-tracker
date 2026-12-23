import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import type { ReactNode } from "react";
import { Nav } from "@/components/nav";
import { SyncButton } from "@/components/sync-button";
import { syncState } from "@/lib/data";
import { hasData } from "@/lib/db";
import "./globals.css";

const geist = Geist({ variable: "--font-geist", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Fitness", template: "%s · Fitness" },
  appleWebApp: { capable: true, title: "Fitness", statusBarStyle: "black" },
};
export const viewport: Viewport = { themeColor: "#0b0c0f", colorScheme: "dark", viewportFit: "cover" };

// Every page reads a database that changes underneath it.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  const ready = hasData();
  return (
    <html lang="en" className={`${geist.variable} antialiased`}>
      <body className="font-sans">
        <div className="mx-auto max-w-[1320px] md:flex">
          <aside className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-page/95 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur md:sticky md:top-0 md:flex md:h-screen md:w-52 md:shrink-0 md:flex-col md:justify-between md:border-t-0 md:px-4 md:pt-6 md:pb-6">
            <div>
              <div className="mb-6 hidden px-3 text-lg font-semibold tracking-tight md:block">Fitness</div>
              <Nav />
            </div>
            <div className="hidden md:block"><SyncButton state={ready ? syncState() : null} /></div>
          </aside>
          <main className="min-w-0 flex-1 px-4 pt-6 pb-[calc(7rem+env(safe-area-inset-bottom))] md:px-8 md:pt-8 md:pb-12">
            {ready && <div className="mb-5 md:hidden"><SyncButton state={syncState()} /></div>}
            {ready ? children : (
              <div className="mx-auto max-w-md py-24 text-center">
                <h1 className="text-2xl font-semibold">No data yet</h1>
                <p className="mt-2 mb-6 text-sub">The first sync fetches your full Garmin history. It takes a couple of minutes.</p>
                <div className="inline-block"><SyncButton state={null} /></div>
              </div>
            )}
          </main>
        </div>
      </body>
    </html>
  );
}
