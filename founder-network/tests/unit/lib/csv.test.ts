/**
 * The CSV parser the made-up dataset is read with (`src/lib/csv.ts`; CONTRACTS, section 0, rule 13):
 * what it reads (quoted fields, a byte-order mark, both line ends) and what it refuses, without
 * quoting a line of the file.
 */

import { describe, expect, it } from 'vitest';

import { CsvFormatError, parseCsv } from '@/lib/csv';

describe('parseCsv', () => {
  it('returns one object per data line, keyed by the header', () => {
    expect(parseCsv('id,name\nB01,First\nB02,Second\n')).toEqual([
      { id: 'B01', name: 'First' },
      { id: 'B02', name: 'Second' },
    ]);
  });

  it('drops a leading byte-order mark, so the first column keeps its name', () => {
    expect(parseCsv('﻿id,name\r\nB01,First\r\n')).toEqual([{ id: 'B01', name: 'First' }]);
  });

  it('accepts CR LF line ends and a last line with no line break', () => {
    expect(parseCsv('id,name\r\nB01,First\r\nB02,Second')).toEqual([
      { id: 'B01', name: 'First' },
      { id: 'B02', name: 'Second' },
    ]);
  });

  it('keeps a comma, a doubled quote and a line break inside a quoted field', () => {
    const text =
      'id,text\r\nB01,"Small tests: one channel, one message"\r\nB02,"She said ""no""\r\nand left"\r\n';
    expect(parseCsv(text)).toEqual([
      { id: 'B01', text: 'Small tests: one channel, one message' },
      { id: 'B02', text: 'She said "no"\r\nand left' },
    ]);
  });

  it('keeps an empty field as an empty string and trims nothing', () => {
    expect(parseCsv('id,topic,note\nB01,, two spaces \n')).toEqual([
      { id: 'B01', topic: '', note: ' two spaces ' },
    ]);
  });

  it('leaves out blank lines', () => {
    expect(parseCsv('id\n\nB01\n\n')).toEqual([{ id: 'B01' }]);
  });

  it('returns no rows for a header with nothing under it', () => {
    expect(parseCsv('id,name\n')).toEqual([]);
  });

  it('refuses a line with the wrong number of fields, without quoting it', () => {
    expect(() => parseCsv('id,name\nB01,First,extra\n')).toThrowError(CsvFormatError);
    expect(() => parseCsv('id,name\nB01,First,extra\n')).toThrowError(/record 2 has 3 fields/);
  });

  it('refuses a quoted field that is never closed', () => {
    expect(() => parseCsv('id,text\nB01,"never closed\n')).toThrowError(CsvFormatError);
  });

  it('refuses an empty text and a repeated column name', () => {
    expect(() => parseCsv('')).toThrowError(CsvFormatError);
    expect(() => parseCsv('id,id\nB01,B02\n')).toThrowError(CsvFormatError);
  });
});
