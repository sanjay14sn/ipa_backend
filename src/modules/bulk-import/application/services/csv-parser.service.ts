import { Injectable } from "@nestjs/common";
import { Readable } from "node:stream";
import csv from "csv-parser";

export interface ParsedRow {
  /** 1-based row index matching the spreadsheet view (header = row 1, first data row = row 2). */
  rowIndex: number;
  data: Record<string, string>;
}

export interface ParsedCsv {
  headers: string[];
  rows: ParsedRow[];
}

@Injectable()
export class CsvParserService {
  async parse(buffer: Buffer): Promise<ParsedCsv> {
    return new Promise<ParsedCsv>((resolve, reject) => {
      const rows: ParsedRow[] = [];
      let headers: string[] = [];
      // Header row is row 1 in spreadsheet view; first data row is row 2.
      let cursor = 1;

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
          rows.push({ rowIndex: cursor, data });
        })
        .on("end", () => resolve({ headers, rows }))
        .on("error", (err: Error) => reject(err));
    });
  }
}
