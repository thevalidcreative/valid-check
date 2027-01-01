"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Moon, Sun, User } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";

export interface Me {
  user: { id: string; email: string; name: string | null; picture: string | null; hasPassword: boolean } | null;
  google: boolean;
  email: boolean;
  upgraded?: boolean;
}
export const useMe = () => useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/auth/me"), staleTime: 60_000 });

const subscribe = (notify: () => void) => {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
};
export function ThemeButton({ className }: { className?: string }) {
  const dark = useSyncExternalStore(subscribe, () => document.documentElement.dataset.theme === "dark", () => false);
  return (
    <button
      type="button"
      className={cn("btn btn-bare", className)}
      aria-label={dark ? "Use light theme" : "Use dark theme"}
      onClick={() => {
        const next = dark ? "light" : "dark";
        document.documentElement.dataset.theme = next;
        try {
          localStorage.setItem("theme", next);
        } catch {}
      }}
    >
      {dark ? <Sun className="size-5" aria-hidden /> : <Moon className="size-5" aria-hidden />}
    </button>
  );
}

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2 no-underline">
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
        <path d="M3 6h26v7a3 3 0 0 0 0 6v7H3v-7a3 3 0 0 0 0-6z" fill="var(--signal)" />
        <path d="m10 16 4.2 4.2L22.5 12" fill="none" stroke="#12151d" strokeWidth="3.2" />
      </svg>
      <span className="sign text-lg">ValidCheck</span>
    </Link>
  );
}

const itemStyle = "block w-full cursor-pointer rounded px-3 py-2 text-left no-underline outline-none data-[highlighted]:bg-sunk";
export function Header() {
  const { data } = useMe();
  const client = useQueryClient();
  const router = useRouter();
  const signOut = async () => {
    await api("/auth/logout", { body: {} }).catch(() => {});
    client.clear();
    router.push("/");
  };
  return (
    <header className="no-print border-b border-line bg-panel">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-signal focus:p-3 focus:text-on-signal">Skip to content</a>
      <div className="wrap flex h-16 items-center justify-between gap-3">
        <Logo href={data?.user ? "/dashboard" : "/"} />
        <nav aria-label="Main" className="flex items-center gap-1">
          <ThemeButton />
          {data?.user ? (
            <>
              <Link href="/dashboard" className="btn btn-bare hidden sm:inline-flex">Events</Link>
              <Menu.Root>
                <Menu.Trigger className="btn btn-bare" aria-label="Your account"><User className="size-5" aria-hidden /></Menu.Trigger>
                <Menu.Portal>
                  <Menu.Content align="end" sideOffset={6} className="panel z-50 w-64 p-1 shadow-lg">
                    <p className="truncate px-3 py-2 text-sm text-soft">{data.user.email}</p>
                    <Menu.Item asChild><Link className={itemStyle} href="/dashboard">Events</Link></Menu.Item>
                    <Menu.Item asChild><Link className={itemStyle} href="/dashboard/profile">Account and activity</Link></Menu.Item>
                    <Menu.Item className={itemStyle} onSelect={signOut}>Sign out</Menu.Item>
                  </Menu.Content>
                </Menu.Portal>
              </Menu.Root>
            </>
          ) : (
            data && <Link href="/auth" className="btn btn-line">Sign in</Link>
          )}
        </nav>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="no-print mt-auto border-t border-line">
      <div className="wrap flex flex-wrap items-center justify-between gap-4 py-6 text-sm text-soft">
        <p>ValidCheck, event check-in</p>
        <nav aria-label="Footer" className="flex gap-5">
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <a href="https://github.com/thevalidcreative/valid-check">Source code</a>
        </nav>
      </div>
    </footer>
  );
}

export function Page({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      <main id="main" className="wrap flex-1 py-8 sm:py-10">{children}</main>
      <Footer />
    </div>
  );
}
