"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { Toaster } from "sonner";
import { ApiFail } from "@/lib/client";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Retrying a refusal never helps; retrying a dropped connection does.
            retry: (count, error) => count < 2 && !(error instanceof ApiFail && error.status >= 400 && error.status < 500),
            refetchOnWindowFocus: true,
          },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      {children}
      <Toaster position="top-center" toastOptions={{ className: "!bg-ink !text-bg !border-0 !font-sans !text-base" }} />
    </QueryClientProvider>
  );
}
