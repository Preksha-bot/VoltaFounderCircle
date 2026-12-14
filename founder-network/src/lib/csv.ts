/**
 * Reads a CSV file's text into rows (spec 09 Part C: the made-up dataset, `Phase2/test-*.csv`).
 *
 * One reader for everything that uses the dataset: the prototype's seed (`src/prototype`) and
 * the dataset tests (`tests/dataset/`). The four files were saved from a spreadsheet, so they
 * start with a byte-order mark, end their lines with CR LF, and put a field that holds a comma, a
 * quote or a line break inside double quotes (RFC 4180). This reader accepts all three and
 * nothing more: it does not guess types, trim values or skip columns.
 */

// Written as an escape: the character itself is invisible, and an editor may strip it.
const BYTE_ORDER_MARK = '\uFEFF';
const QUOTE = '"';
const COMMA = ',';

/** One row of a CSV file: the value of each column, by the column's name in the header line. */
export type CsvRow = Readonly<Record<string, string>>;

/** Thrown when a CSV text cannot be read. The message names the line, never a value. */
export class CsvFormatError extends Error {
  constructor(problem: string) {
    super(`The CSV text cannot be read: ${problem}`);
    this.name = 'CsvFormatError';
  }
}

/** Splits CSV text into records of raw fields, honouring quoted fields (RFC 4180). */
function splitIntoRecords(text: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let isInsideQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (isInsideQuotes) {
      if (character !== QUOTE) field += character;
      else if (text[index + 1] === QUOTE) {
        // A doubled quote inside a quoted field is one quote.
        field += QUOTE;
        index += 1;
      } else isInsideQuotes = false;
    } else if (character === QUOTE && field === '') {
      isInsideQuotes = true;
    } else if (character === COMMA) {
      record.push(field);
      field = '';
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      record.push(field);
      records.push(record);
      record = [];
      field = '';
    } else {
      field += character;
    }
  }
  if (isInsideQuotes) throw new CsvFormatError('a quoted field is never closed');
  // The last line may or may not end with a line break.
  if (field !== '' || record.length > 0) {
    record.push(field);
    records.push(record);
  }
  return records;
}

/**
 * Parses CSV text whose first line names the columns.
 *
 * @param text the file's content, as read with `utf8`. A leading byte-order mark is dropped.
 * @returns one object per data line, in file order, keyed by column name. Values are the text
 *   as written: nothing is trimmed and an empty field is `''`. Blank lines are left out.
 * @throws CsvFormatError when there is no header line, a column name is repeated or empty, a
 *   quoted field is never closed, or a line has a different number of fields from the header.
 */
export function parseCsv(text: string): CsvRow[] {
  const body = text.startsWith(BYTE_ORDER_MARK) ? text.slice(BYTE_ORDER_MARK.length) : text;
  const [header, ...lines] = splitIntoRecords(body);
  if (header === undefined) throw new CsvFormatError('it has no header line');
  if (header.some((name) => name === '') || new Set(header).size !== header.length) {
    throw new CsvFormatError('a column name is empty or repeated');
  }

  const rows: CsvRow[] = [];
  lines.forEach((fields, lineIndex) => {
    const isBlankLine = fields.length === 1 && fields[0] === '';
    if (isBlankLine) return;
    if (fields.length !== header.length) {
      // Record 1 is the header, so the first data record is record 2.
      throw new CsvFormatError(
        `record ${lineIndex + 2} has ${fields.length} fields, the header has ${header.length}`,
      );
    }
    rows.push(Object.fromEntries(header.map((name, column) => [name, fields[column] ?? ''])));
  });
  return rows;
}
