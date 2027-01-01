"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import { AlertTriangle, CheckCircle2, Info, Loader2, X } from "lucide-react";
import { createContext, useContext, useId, useRef, type ButtonHTMLAttributes, type ComponentProps, type ReactNode } from "react";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

const LOOKS = { main: "btn-main", line: "btn-line", bare: "btn-bare", stop: "btn-stop" };
export function Button({
  look = "line", big, busy, className, children, disabled, type = "button", ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { look?: keyof typeof LOOKS; big?: boolean; busy?: boolean }) {
  return (
    <button type={type} className={cn("btn", LOOKS[look], big && "btn-big", className)} disabled={disabled || busy} aria-busy={busy || undefined} {...props}>
      {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

const FieldContext = createContext<{ id: string; describedBy?: string; invalid: boolean } | null>(null);
export function Field({ label, hint, error, optional, children, className }: {
  label: ReactNode; hint?: ReactNode; error?: string; optional?: boolean; children: ReactNode; className?: string;
}) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("grid content-start gap-1.5", className)}>
      <label htmlFor={id} className="font-semibold">
        {label} {optional && <span className="font-normal text-soft">(optional)</span>}
      </label>
      {hint && <p id={`${id}-hint`} className="text-sm text-soft">{hint}</p>}
      <FieldContext value={{ id, describedBy, invalid: !!error }}>{children}</FieldContext>
      {error && <p id={`${id}-error`} className="text-sm font-semibold text-stop">{error}</p>}
    </div>
  );
}
function useField() {
  const f = useContext(FieldContext);
  return f ? { id: f.id, "aria-describedby": f.describedBy, "aria-invalid": f.invalid || undefined } : {};
}
export const Input = ({ className, ...p }: ComponentProps<"input">) => <input {...useField()} className={cn("field", className)} {...p} />;
export const Textarea = ({ className, ...p }: ComponentProps<"textarea">) => <textarea rows={3} {...useField()} className={cn("field", className)} {...p} />;
export const Select = ({ className, ...p }: ComponentProps<"select">) => <select {...useField()} className={cn("field", className)} {...p} />;

export function Check({ label, hint, error, ...props }: Omit<ComponentProps<"input">, "type"> & { label: ReactNode; hint?: ReactNode; error?: string }) {
  const id = useId();
  return (
    <div className="flex gap-3">
      <input type="checkbox" id={id} aria-describedby={hint || error ? `${id}-hint` : undefined} aria-invalid={!!error || undefined} className="mt-0.5" {...props} />
      <div>
        <label htmlFor={id} className="font-semibold">{label}</label>
        {(hint || error) && (
          <p id={`${id}-hint`} className="text-sm">
            {error && <span className="block font-semibold text-stop">{error}</span>}
            {hint && <span className="text-soft">{hint}</span>}
          </p>
        )}
      </div>
    </div>
  );
}

const NOTES = {
  info: ["bg-sunk text-ink", Info],
  go: ["bg-go-wash text-go", CheckCircle2],
  stop: ["bg-stop-wash text-stop", AlertTriangle],
  wait: ["bg-wait-wash text-wait", AlertTriangle],
} as const;
export function Note({ tone = "info", children, action, className }: { tone?: keyof typeof NOTES; children: ReactNode; action?: ReactNode; className?: string }) {
  const [style, Icon] = NOTES[tone];
  return (
    <div role={tone === "stop" ? "alert" : undefined} className={cn("flex flex-wrap items-center gap-3 rounded-md px-4 py-3", style, className)}>
      <Icon className="size-5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 basis-48">{children}</div>
      {action}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-3 rounded-lg border-2 border-dashed border-line px-6 py-12 text-center">
      <h2>{title}</h2>
      {children && <p className="max-w-md text-soft">{children}</p>}
      {action}
    </div>
  );
}

export function Loading({ rows = 3, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div role="status" className="grid gap-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton h-16" />)}
    </div>
  );
}

export function Failed({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <Note tone="stop" action={retry && <Button onClick={retry}>Try again</Button>}>
      {error instanceof Error ? error.message : "This didn't load."}
    </Note>
  );
}

export function Dialog({ open, onClose, title, description, children, wide }: {
  open: boolean; onClose: () => void; title: string; description?: ReactNode; children: ReactNode; wide?: boolean;
}) {
  // Radix returns focus to its own trigger, and these dialogs are opened by ordinary buttons.
  const opener = useRef<HTMLElement | null>(null);
  return (
    <RadixDialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <RadixDialog.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          onOpenAutoFocus={() => { opener.current = document.activeElement as HTMLElement | null; }}
          onCloseAutoFocus={(e) => { e.preventDefault(); opener.current?.focus(); }}
          className={cn("fixed inset-x-0 bottom-0 z-50 grid max-h-[92dvh] gap-4 overflow-y-auto rounded-t-xl bg-panel p-5 sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:p-6", wide ? "sm:max-w-2xl" : "sm:max-w-md")}
        >
          <div className="flex items-start justify-between gap-4">
            <RadixDialog.Title className="text-xl">{title}</RadixDialog.Title>
            <RadixDialog.Close className="btn btn-bare -mr-2 -mt-2" aria-label="Close"><X className="size-5" aria-hidden /></RadixDialog.Close>
          </div>
          {description && <RadixDialog.Description className="text-soft">{description}</RadixDialog.Description>}
          {children}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

export function Face({ name, picture, size = "size-10" }: { name: string; picture?: string | null; size?: string }) {
  if (picture?.startsWith("https://"))
    // A remote avatar at a fixed small size gains nothing from the image optimiser.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={picture} alt="" referrerPolicy="no-referrer" className={cn("shrink-0 rounded-md object-cover", size)} />;
  return <span aria-hidden className={cn("grid shrink-0 place-items-center rounded-md bg-sunk text-sm font-bold", size)}>{initials(name)}</span>;
}
