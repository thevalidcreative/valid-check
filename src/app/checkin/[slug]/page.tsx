import type { Metadata } from "next";
import { Footer, Header } from "@/components/shell";
import { loadEvent } from "@/lib/server/access";
import { CheckIn } from "./view";

export async function generateMetadata({ params }: PageProps<"/checkin/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  // The page explains a missing event or a database problem itself.
  const event = await loadEvent(slug).catch(() => null);
  return event ? { title: event.title, description: event.description ?? `Register or check in for ${event.title}.` } : { title: "Event" };
}

export default async function CheckInPage({ params }: PageProps<"/checkin/[slug]">) {
  const { slug } = await params;
  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      <main id="main" className="wrap !max-w-lg flex-1 py-8"><CheckIn slug={slug} /></main>
      <Footer />
    </div>
  );
}
