import { Injectable } from "@nestjs/common";
import { Readable } from "node:stream";
import csv from "csv-parser";

export interface ParsedRow {
  /** 1-based row index matching the spreadsheet view (header = row 1, first data row = row 2). */
  rowIndex: number;
  data: Record<string, string>;
  /**
   * Number of CSV fields actually present on this row (quote-aware count
   * from the raw line). Compare against `headers.length` to detect rows
   * with a stray unquoted comma — csv-parser silently drops the overflow
   * cell, which otherwise surfaces as cryptic "shifted-value" errors
   * downstream (e.g. a date appearing in the previousMarks cell).
   */
  fieldCount: number;
}

export interface ParsedCsv {
  headers: string[];
  rows: ParsedRow[];
}

/**
 * Quote-aware CSV field count for a single line. Handles `""` as an escaped
 * quote inside a quoted field. Returns the number of comma-separated fields
 * the line *actually* contains, regardless of how many headers the file has.
 */
function countCsvFields(line: string): number {
  let count = 1;
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && line[i + 1] === '"') {
      i++;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (ch === "," && !inQuotes) count++;
  }
  return count;
}

@Injectable()
export class CsvParserService {
  async parse(buffer: Buffer): Promise<ParsedCsv> {
    // Pre-compute the field count of every non-empty line so we can later
    // tell the consumer whether a row's structure matches the header row.
    // csv-parser drops overflow cells silently, so we cannot reconstruct
    // this from the parsed data alone.
    const text = buffer.toString("utf-8").replace(/^\uFEFF/, "");
    const lines = text.split(/\r?\n/);
    const dataLineCounts: number[] = [];
    let seenHeader = false;
    for (const raw of lines) {
      if (!raw.trim()) continue;
      if (!seenHeader) {
        seenHeader = true;
        continue;
      }
      dataLineCounts.push(countCsvFields(raw));
    }

    return new Promise<ParsedCsv>((resolve, reject) => {
      const rows: ParsedRow[] = [];
      let headers: string[] = [];
      // Header row is row 1 in spreadsheet view; first data row is row 2.
      let cursor = 1;
      let dataIdx = 0;

      Readable.from(buffer)
        .pipe(
          csv({
            mapValues: ({ value }: { value: string }) =>
              typeof value === "string" ? value.trim() : value,
          }),
        )
        .on("headers", (h: string[]) => {
          headers = h;
        })
        .on("data", (data: Record<string, string>) => {
          cursor += 1;
          rows.push({
            rowIndex: cursor,
            data,
            fieldCount: dataLineCounts[dataIdx++] ?? 0,
          });
        })
        .on("end", () => resolve({ headers, rows }))
        .on("error", (err: Error) => reject(err));
    });
  }
}
