import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Footer, Header } from "@/components/shell";

const ANSWERS = [
  { word: "Let in", name: "Ada Obi", note: "General", style: "bg-go text-bg" },
  { word: "Already in", name: "Ben Hale", note: "Scanned at 18:42", style: "bg-signal text-on-signal" },
  { word: "Not on the list", name: "Unknown ticket", note: "Search by name instead", style: "bg-stop text-bg" },
];

const PARTS = [
  {
    title: "Before the doors open",
    items: [
      ["Registration page", "Your own questions, ticket types with limits, a waiting list that moves up by itself, and consent wording you control."],
      ["Spreadsheet import", "Upload a CSV, match the columns, and see exactly which rows were skipped and why."],
      ["Tickets and badges", "Each guest gets a private QR ticket and a calendar file. Print name badges on sheets or label rolls."],
    ],
  },
  {
    title: "At the door",
    items: [
      ["Scan from any phone", "Staff open a link. There's no app to install and no account to create."],
      ["Works offline", "The guest list is saved on the phone. Scans made without a connection sync when it returns."],
      ["Self-service", "Guests can check in on their own phone, or at a tablet you leave at the entrance."],
    ],
  },
  {
    title: "While it's running, and after",
    items: [
      ["Live arrivals", "Who is inside, who has left, how full you are, and when the rush came."],
      ["Limited access", "Scanner links show names but no contact details, and you can turn each one off at once."],
      ["Data that leaves", "Erase guest details on a schedule or straight away. Guests can erase their own."],
    ],
  },
];

export default function Home() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      <main id="main" className="flex-1">
        <section className="wrap grid items-center gap-12 py-12 sm:py-20 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <h1 className="!text-[clamp(2.5rem,1.6rem+4.4vw,4.75rem)] !leading-[0.98]">Know who&rsquo;s in the room.</h1>
            <p className="mt-6 max-w-[34rem] text-lg text-soft">
              ValidCheck registers your guests, scans their tickets at the door, and keeps count as they arrive. It keeps scanning when the venue Wi-Fi drops.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/auth?mode=signup" className="btn btn-main btn-big">Create an event <ArrowRight className="size-5" aria-hidden /></Link>
              <Link href="/auth" className="btn btn-line btn-big">Sign in</Link>
            </div>
          </div>
          <figure>
            <div className="grid gap-2">
              {ANSWERS.map((a, i) => (
                <div key={a.word} className={`grid rounded-lg px-5 sm:px-7 ${a.style} ${i === 0 ? "py-9" : "py-4"}`}>
                  <span className={`sign ${i === 0 ? "text-5xl sm:text-6xl" : "text-2xl"}`}>{a.word}</span>
                  <span className={i === 0 ? "mt-3 text-xl font-semibold" : "font-medium"}>{a.name}, {a.note.charAt(0).toLowerCase() + a.note.slice(1)}</span>
                </div>
              ))}
            </div>
            <figcaption className="mt-3 text-sm text-soft">What door staff see after a scan. Example names.</figcaption>
          </figure>
        </section>

        <div className="border-t border-line bg-panel">
          <div className="wrap grid gap-12 py-14 sm:py-20">
            {PARTS.map((part) => (
              <section key={part.title} className="grid gap-6 lg:grid-cols-[16rem_1fr]">
                <h2 className="text-2xl">{part.title}</h2>
                <dl className="grid gap-x-8 gap-y-6 sm:grid-cols-3">
                  {part.items.map(([name, text]) => (
                    <div key={name}>
                      <dt className="font-bold">{name}</dt>
                      <dd className="mt-1 text-soft">{text}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
