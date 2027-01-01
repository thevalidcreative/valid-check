"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { Page, useMe } from "@/components/shell";
import { Failed, Loading, Note } from "@/components/ui";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const me = useMe();
  const router = useRouter();
  const path = usePathname();
  const out = me.data && !me.data.user;
  useEffect(() => {
    if (out) router.replace(`/auth?next=${encodeURIComponent(path)}`);
  }, [out, path, router]);

  return (
    <Page>
      {me.error ? <Failed error={me.error} retry={() => me.refetch()} /> : !me.data?.user ? <Loading /> : (
        <>
          {me.data.upgraded === false && (
            <Note tone="wait" className="mb-6">
              <strong>Database update needed.</strong> Events and on-the-day check-in work. Tickets, scanning, imports, staff links and the other new features turn on
              after you run <code>npm run db:migrate</code>. The README explains how.
            </Note>
          )}
          {children}
        </>
      )}
    </Page>
  );
}
