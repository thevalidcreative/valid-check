/** RFC 4180 parser: quoted fields, doubled quotes, commas and newlines in quotes, , ; or tab. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const firstLine = text.slice(0, text.search(/[\r\n]|$/));
  const delimiter = [",", ";", "\t"].reduce((best, d) =>
    firstLine.split(d).length > firstLine.split(best).length ? d : best,
  );
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  const endField = () => {
    row.push(field.trim());
    field = "";
  };
  const endRow = () => {
    endField();
    if (row.some((f) => f !== "")) rows.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field.trim() === "") {
      field = "";
      quoted = true;
    } else if (c === delimiter) endField();
    else if (c === "\n") endRow();
    else if (c !== "\r") field += c;
    else if (text[i + 1] !== "\n") endRow();
  }
  if (field !== "" || row.length) endRow();
  return rows;
}

/**
 * Quotes a value and defuses spreadsheet formulas. Attendees choose their own
 * names and answers, and =, +, -, @ at the start would run as a formula in Excel.
 */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s) && !/^\+?[\d\s()-]+$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const toCsv = (rows: unknown[][]) =>
  "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";

const GUESSES: Record<string, RegExp> = {
  fullName: /^(full ?name|name|attendee( name)?|guest( name)?)$/i,
  firstName: /^(first ?name|given ?name|forename)$/i,
  lastName: /^(last ?name|surname|family ?name)$/i,
  email: /^(e-?mail( address)?|attendee email)$/i,
  phone: /^(phone( number)?|mobile( number)?|tel(ephone)?)$/i,
  ticketType: /^(ticket( ?type)?|type|category)$/i,
};

/** Suggests which CSV column holds which field. Returns column indexes. */
export function guessColumns(headers: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [field, pattern] of Object.entries(GUESSES)) {
    const i = headers.findIndex((h) => pattern.test(h.replace(/[_-]/g, " ").trim()) || pattern.test(h.trim()));
    if (i >= 0) out[field] = i;
  }
  return out;
}
