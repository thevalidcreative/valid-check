"use client";

import { useState } from "react";
import { Button, Dialog, Field, Note, Select } from "@/components/ui";
import { api, failMessage } from "@/lib/client";
import { guessColumns, parseCsv, toCsv } from "@/lib/csv";
import type { EventDetail } from "@/lib/types";

interface Sheet { name: string; headers: string[]; rows: string[][] }
interface Result { added: number; skipped: { row: number; reason: string }[] }

/** Excel on Windows still saves CSV in the old Western code page, which breaks names like Zoë if read as UTF-8. */
async function readText(file: File) {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function ImportDialog({ event, onClose, onDone }: { event: EventDetail; onClose: () => void; onDone: () => void }) {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [columns, setColumns] = useState<Record<string, number>>({});
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const { questions, ticketTypes } = event.settings;

  const fields: [string, string, boolean][] = [
    ["fullName", "Full name", false],
    ["firstName", "First name", false],
    ["lastName", "Last name", false],
    ["email", "Email", true],
    ["phone", "Phone", false],
    ...(ticketTypes.length ? [["ticketType", "Ticket type", false] as [string, string, boolean]] : []),
    ...questions.map((q): [string, string, boolean] => [`q:${q.id}`, q.label, false]),
  ];
  const cell = (row: string[], field: string) => (columns[field] === undefined ? "" : (row[columns[field]] ?? ""));
  const nameOf = (row: string[]) => cell(row, "fullName") || `${cell(row, "firstName")} ${cell(row, "lastName")}`.trim();
  const ready = columns.email !== undefined && ["fullName", "firstName", "lastName"].some((f) => columns[f] !== undefined);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setProblem("");
    if (/\.(xlsx?|ods|numbers)$/i.test(file.name)) return setProblem("That's a spreadsheet file. Open it and use Save as or Download, then choose CSV.");
    const [headers, ...rows] = parseCsv(await readText(file));
    if (!headers || !rows.length) return setProblem("That file has no rows under its headings.");
    if (rows.length > 5000) return setProblem(`That file has ${rows.length.toLocaleString("en-GB")} rows. Split it into files of 5,000 or fewer.`);
    const guess = guessColumns(headers);
    if (guess.fullName !== undefined) {
      delete guess.firstName;
      delete guess.lastName;
    }
    for (const q of questions) {
      const i = headers.findIndex((h) => h.toLowerCase() === q.label.toLowerCase());
      if (i >= 0) guess[`q:${q.id}`] = i;
    }
    setColumns(guess);
    setSheet({ name: file.name, headers, rows });
  };

  const run = async () => {
    if (!sheet) return;
    setBusy(true);
    setProblem("");
    try {
      const rows = sheet.rows.map((r) => ({
        fullName: nameOf(r), email: cell(r, "email"), phone: cell(r, "phone"), ticketType: cell(r, "ticketType"),
        answers: Object.fromEntries(questions.filter((q) => columns[`q:${q.id}`] !== undefined).map((q) => [q.id, cell(r, `q:${q.id}`)])),
      }));
      setResult(await api<Result>(`/events/${event.slug}/import`, { body: { rows }, timeout: 60_000 }));
      onDone();
    } catch (error) {
      setProblem(failMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const downloadSkipped = () => {
    if (!sheet || !result) return;
    const csv = toCsv([[...sheet.headers, "Why it was skipped"], ...result.skipped.map((s) => [...sheet.rows[s.row - 1], s.reason])]);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    link.download = "skipped.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  return (
    <Dialog open onClose={onClose} title={result ? "Import finished" : "Import guests"} wide>
      {result && sheet ? (
        <div className="grid gap-4">
          <Note tone={result.added ? "go" : "wait"}><strong>{result.added} added.</strong> {result.skipped.length > 0 && `${result.skipped.length} skipped.`}</Note>
          {result.skipped.length > 0 && (
            <>
              <ul className="max-h-64 divide-y divide-line overflow-y-auto border-y border-line text-sm">
                {result.skipped.slice(0, 200).map((s) => (
                  <li key={s.row} className="flex flex-wrap justify-between gap-x-4 py-2">
                    <span className="[overflow-wrap:anywhere]">{nameOf(sheet.rows[s.row - 1]) || cell(sheet.rows[s.row - 1], "email") || `Row ${s.row + 1}`}</span>
                    <span className="text-soft">{s.reason}</span>
                  </li>
                ))}
              </ul>
              <Button onClick={downloadSkipped}>Download the skipped rows to fix</Button>
            </>
          )}
          <Button look="main" onClick={onClose}>Done</Button>
        </div>
      ) : !sheet ? (
        <div className="grid gap-4">
          <Field label="Choose a CSV file" hint="From Excel, Google Sheets or another ticketing service. It needs a heading row, a name and an email.">
            <input type="file" accept=".csv,.tsv,.txt,text/csv" aria-label="Choose a CSV file" className="field py-2 file:mr-3 file:rounded file:border-0 file:bg-sunk file:px-3 file:py-1 file:font-semibold file:text-ink" onChange={(e) => choose(e.target.files?.[0])} />
          </Field>
          {problem && <Note tone="stop">{problem}</Note>}
        </div>
      ) : (
        <div className="grid gap-5">
          <p className="text-soft">{sheet.rows.length} {sheet.rows.length === 1 ? "row" : "rows"} in {sheet.name}. Check that each detail comes from the right column.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map(([id, label, required]) => (
              <Field key={id} label={label} optional={!required}>
                <Select value={columns[id] ?? ""} onChange={(e) => setColumns((old) => {
                  const next = { ...old };
                  if (e.target.value === "") delete next[id];
                  else next[id] = Number(e.target.value);
                  return next;
                })}>
                  <option value="">Not in the file</option>
                  {sheet.headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                </Select>
              </Field>
            ))}
          </div>
          <div>
            <h3>First rows</h3>
            <ul className="mt-2 divide-y divide-line border-y border-line text-sm">
              {sheet.rows.slice(0, 3).map((r, i) => (
                <li key={i} className="py-2 [overflow-wrap:anywhere]">{[nameOf(r) || "No name", cell(r, "email") || "no email", cell(r, "phone"), cell(r, "ticketType")].filter(Boolean).join(", ")}</li>
              ))}
            </ul>
          </div>
          <p className="text-sm text-soft">Importing doesn&rsquo;t email anyone, and it ignores capacity. People already on the list are skipped.</p>
          {problem && <Note tone="stop">{problem}</Note>}
          <div className="flex flex-wrap gap-2">
            <Button look="main" busy={busy} disabled={!ready} onClick={run}>Import {sheet.rows.length} {sheet.rows.length === 1 ? "guest" : "guests"}</Button>
            <Button onClick={() => setSheet(null)}>Choose another file</Button>
          </div>
          {!ready && <p className="text-sm font-semibold text-stop">Choose the columns that hold the name and the email.</p>}
        </div>
      )}
    </Dialog>
  );
}
