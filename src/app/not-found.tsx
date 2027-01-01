import Link from "next/link";
import { Page } from "@/components/shell";

export default function NotFound() {
  return (
    <Page>
      <div className="grid max-w-lg gap-5">
        <h1>There&rsquo;s nothing at this address</h1>
        <p className="text-soft">The link may be old or incomplete. If someone sent it to you, ask them for a new one.</p>
        <Link href="/" className="btn btn-main justify-self-start">Go to the home page</Link>
      </div>
    </Page>
  );
}
