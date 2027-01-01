import type { Metadata } from "next";
import { Footer, Header } from "@/components/shell";
import { TicketView } from "@/components/ticket";

export const metadata: Metadata = { title: "Your ticket", robots: { index: false, follow: false } };

export default async function TicketPage({ params }: PageProps<"/t/[code]">) {
  const { code } = await params;
  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      <main id="main" className="wrap !max-w-lg flex-1 py-8"><TicketView code={code} /></main>
      <Footer />
    </div>
  );
}
