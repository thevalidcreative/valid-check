export class ApiFail extends Error {
  constructor(public status: number, message: string, public code = "", public fields: Record<string, string> = {}) {
    super(message);
  }
  /** The request never got an answer, so what it asked for may or may not have happened. */
  get offline() {
    return this.status === 0;
  }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown; timeout?: number } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? (options.body === undefined ? "GET" : "POST"),
      headers: options.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(options.timeout ?? 20_000),
      cache: "no-store",
    });
  } catch {
    throw new ApiFail(0, "No connection. Check your internet and try again.", "OFFLINE");
  }
  const json = await response.json().catch(() => null);
  if (!response.ok) throw new ApiFail(response.status, json?.error ?? "Something went wrong. Try again.", json?.code, json?.fields);
  return json.data as T;
}

export const failMessage = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");
