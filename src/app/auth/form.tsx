"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useMe } from "@/components/shell";
import { Button, Field, Input, Note } from "@/components/ui";
import { ApiFail, api, failMessage } from "@/lib/client";
import { safeNext } from "@/lib/format";

export function AuthForm() {
  const params = useSearchParams();
  const router = useRouter();
  const client = useQueryClient();
  const me = useMe();
  const next = safeNext(params.get("next"));
  const [signup, setSignup] = useState(params.get("mode") === "signup");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ message: string; fields: Record<string, string> } | null>(
    params.get("error") ? { message: "Google sign-in didn't finish. Try again, or use your email.", fields: {} } : null,
  );
  const signedIn = !!me.data?.user;
  useEffect(() => {
    if (signedIn) router.replace(next);
  }, [signedIn, next, router]);

  return (
    <div className="mx-auto grid max-w-md gap-6">
      <h1>{signup ? "Create your account" : "Sign in"}</h1>
      {me.data?.google && (
        <>
          <a href={`/api/auth/google?next=${encodeURIComponent(next)}`} className="btn btn-line">Continue with Google</a>
          <p className="flex items-center gap-3 text-sm text-soft before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">or use your email</p>
        </>
      )}
      <form
        noValidate
        className="grid gap-5"
        onSubmit={async (e) => {
          e.preventDefault();
          const body = Object.fromEntries(new FormData(e.currentTarget));
          setBusy(true);
          setProblem(null);
          try {
            await api(signup ? "/auth/signup" : "/auth/login", { body });
            await client.invalidateQueries({ queryKey: ["me"] });
            router.replace(next);
          } catch (error) {
            setProblem({ message: failMessage(error), fields: error instanceof ApiFail ? error.fields : {} });
          } finally {
            setBusy(false);
          }
        }}
      >
        {signup && <Field label="Your name" error={problem?.fields.name}><Input name="name" autoComplete="name" /></Field>}
        <Field label="Email" error={problem?.fields.email}><Input name="email" type="email" autoComplete="email" autoCapitalize="none" /></Field>
        <Field label="Password" hint={signup ? "At least 10 characters." : undefined} error={problem?.fields.password}>
          <Input name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} />
        </Field>
        {problem && <Note tone="stop">{problem.message}</Note>}
        <Button type="submit" look="main" big busy={busy}>{signup ? "Create account" : "Sign in"}</Button>
      </form>
      <p>
        {signup ? "Already have an account?" : "New here?"}{" "}
        <button type="button" className="font-semibold underline" onClick={() => { setSignup(!signup); setProblem(null); }}>
          {signup ? "Sign in" : "Create an account"}
        </button>
      </p>
      {!signup && <p className="text-sm text-soft">ValidCheck can&rsquo;t email a password reset yet. {me.data?.google ? "If you've lost your password, continue with Google using the same email." : "Keep your password somewhere safe."}</p>}
    </div>
  );
}
