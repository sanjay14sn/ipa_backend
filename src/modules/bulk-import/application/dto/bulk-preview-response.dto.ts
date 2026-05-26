/**
 * Per-row result of the preview step. The frontend renders each row as a
 * card with one dropdown / input per field in `data`. Lookup fields hold
 * their resolved ID (string|number) or `null` when resolution failed; other
 * fields hold strings/numbers as appropriate.
 */
export interface PreviewRow<TData> {
  /** 1-based row index matching the spreadsheet view (header = row 1). */
  rowIndex: number;
  /**
   * Commit-ready data. Lookup fields hold resolved IDs; free-text and
   * numeric fields hold their parsed values. Null on a lookup field means
   * the CSV value couldn't be resolved — the corresponding error appears
   * in `errors[]` and the admin fixes it via the dropdown.
   */
  data: TData;
  errors: Array<{ field: string; message: string }>;
  warnings: Array<{ field: string; message: string }>;
}

export interface BulkPreviewSummary {
  total: number;
  valid: number;
  invalid: number;
}

export interface BulkPreviewResponse<TData> {
  rows: Array<PreviewRow<TData>>;
  summary: BulkPreviewSummary;
}

export interface BulkCommitResponse<TCreated> {
  created: Array<{ rowIndex: number; record: TCreated }>;
  failed: Array<{ rowIndex: number; error: string }>;
}
