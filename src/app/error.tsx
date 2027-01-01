"use client";

import { Button } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="wrap grid max-w-lg content-center gap-5 py-20">
      <h1>This page stopped working</h1>
      <p className="text-soft">Nothing you saved has been lost. Try again, or reload the page.</p>
      <Button look="main" className="justify-self-start" onClick={reset}>Try again</Button>
    </main>
  );
}
