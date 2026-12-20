// Downloads a table as a CSV file or an Excel workbook, in the browser. exceljs is loaded only when needed.
import type ExcelJS from "exceljs";
import { moneyShown } from "./calc";

export type Cell = string | number | null | undefined;
export type Sheet = { name: string; head: string[]; rows: Cell[][]; money?: number[]; /** Columns holding a yyyy-mm-dd date. */ dates?: number[]; /** Columns added up at the foot of the PDF. */ total?: number[]; /** Columns that go on the PDF, when not all fit. */ pdf?: number[] };

/** Settings → Valuations and prices off: every money column of a download goes out blank. */
export const plain = (s: Sheet): Sheet => (moneyShown() || !s.money?.length ? s : { ...s, rows: s.rows.map((r) => r.map((v, i) => (s.money!.includes(i) ? "" : v))) });

export const save = (blob: Blob, name: string) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};

/** One table as CSV (opens in Excel, Google Sheets and Tally imports). A BOM keeps ₹ and Hindi text readable in Excel. */
export function downloadCsv(file: string, sheet: Sheet) {
  const s = plain(sheet);
  const esc = (v: Cell) => { const t = v == null ? "" : String(v); return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const text = [s.head, ...s.rows].map((r) => r.map(esc).join(",")).join("\r\n");
  save(new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" }), file.endsWith(".csv") ? file : `${file}.csv`);
}

/** One or more tables as an Excel workbook: bold header row, frozen, money columns in ₹ with two decimals. */
export async function downloadXlsx(file: string, sheets: Sheet[]) {
  const mod = await import("exceljs");
  const Workbook = (mod as unknown as { default?: typeof ExcelJS }).default?.Workbook ?? (mod as unknown as typeof ExcelJS).Workbook;
  const wb = new Workbook();
  wb.creator = "Sankhya OS";
  for (const s of sheets.map(plain)) {
    const ws = wb.addWorksheet(s.name.slice(0, 31).replace(/[\\/?*[\]:]/g, " "), { views: [{ state: "frozen", ySplit: 1 }] });
    ws.addRow(s.head);
    ws.getRow(1).font = { bold: true };
    for (const r of s.rows) ws.addRow(r.map((v) => (v == null ? "" : v)));
    s.head.forEach((h, i) => {
      const col = ws.getColumn(i + 1);
      const longest = Math.max(h.length, ...s.rows.map((r) => String(r[i] ?? "").length));
      col.width = Math.min(48, Math.max(10, longest + 2));
      if (s.money?.includes(i)) col.numFmt = '"₹"#,##,##0.00;[Red]-"₹"#,##,##0.00';
    });
  }
  const buf = await wb.xlsx.writeBuffer();
  save(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), file.endsWith(".xlsx") ? file : `${file}.xlsx`);
}
