"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Loading, Note } from "@/components/ui";
import { ApiFail, api, failMessage } from "@/lib/client";

const KEY = "join-token";

/** The token sits after the #, so browsers never send it to a server in a request line. */
export function Join() {
  const [problem, setProblem] = useState<{ message: string; retry: boolean } | null>(null);
  const started = useRef(false);

  const join = async () => {
    setProblem(null);
    const token = window.location.hash.slice(1) || sessionStorage.getItem(KEY);
    if (!token) return setProblem({ message: "This link is incomplete. Copy the whole link, or ask the organiser for a new one.", retry: false });
    try {
      const { goto } = await api<{ goto: string }>("/join", { body: { token } });
      sessionStorage.removeItem(KEY);
      // A full load, so the scanner's offline copy includes the page itself.
      window.location.replace(goto);
    } catch (error) {
      if (error instanceof ApiFail && error.code === "SIGN_IN") {
        sessionStorage.setItem(KEY, token);
        window.location.replace("/auth?next=/join");
        return;
      }
      const offline = error instanceof ApiFail && error.offline;
      if (!offline) sessionStorage.removeItem(KEY);
      setProblem({ message: failMessage(error), retry: offline });
    }
  };
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void Promise.resolve().then(join);
  });

  return problem ? <Note tone="stop" action={problem.retry && <Button onClick={join}>Try again</Button>}>{problem.message}</Note> : <Loading label="Opening your access" rows={1} />;
}
