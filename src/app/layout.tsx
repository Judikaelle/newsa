import type { Metadata } from "next";
import { cookies } from "next/headers";
import { parseScale, parseTheme, SCALE_COOKIE, THEME_COOKIE } from "@/lib/prefs";
import { Nav } from "@/components/nav";
import { Shortcuts } from "@/components/shortcuts";
import { Highlighter } from "@/components/highlighter";
import { readingPrefsRepo } from "@/lib/repo";
import { lastEngineCheck, updateAvailable } from "@/lib/engine/update";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Newsa", template: "%s · Newsa" },
  description: "Ce qui s'est vraiment dit ces 30 derniers jours, classé par engagement.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const jar = await cookies();
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  const scale = parseScale(jar.get(SCALE_COOKIE)?.value);
  const check = lastEngineCheck();
  return (
    <html lang="fr" data-theme={theme === "auto" ? undefined : theme} style={{ "--brief-scale": scale } as React.CSSProperties}>
      <body className="min-h-dvh">
        <div className="mx-auto flex min-h-dvh max-w-[1280px] flex-col md:flex-row">
          <Nav theme={theme} engineUpdate={updateAvailable(check) ? check!.latest : null} />
          <Shortcuts />
          <Highlighter terms={readingPrefsRepo().highlights()} />
          <main className="min-w-0 flex-1 px-5 pb-20 pt-8 md:px-10 md:pt-12">{children}</main>
        </div>
      </body>
    </html>
  );
}
