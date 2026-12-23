"use client";

import * as XLSX from "xlsx";
import type { AppState, Participant } from "./types";
import { normalizeParticipantCode } from "./exchange";
import { uid } from "./store";

export type ImportPreview = {
  fileName: string;
  rows: Participant[];
  skippedEmpty: number;
  duplicateCodes: number;
  mapping: { id: string; name: string; position: string; dept: string };
  generatedIds: Set<string>;
  headerFound: boolean;
};

const ID_KEYS = [
  "id",
  "no",
  "code",
  "emp",
  "employee",
  "รหัส",
  "เลข",
  "ลำดับ",
  "ticket",
];
const NAME_KEYS = [
  "name",
  "full",
  "ชื่อ-นามสกุล",
  "ชื่อ - นามสกุล",
  "ชื่อนามสกุล",
  "ชื่อ",
  "ผู้เข้าร่วม",
];
const DEPT_KEYS = [
  "dept",
  "department",
  "nick",
  "team",
  "division",
  "แผนก",
  "ฝ่าย",
  "สายงาน",
  "แผนกงาน",
  "ชื่อเล่น",
  "หน่วยงาน",
  "สังกัด",
];
const POSITION_KEYS = ["ตำแหน่ง", "position", "job title", "jobtitle", "role"];

function findCol(header: string[], keys: string[], taken: Set<number>): number {
  for (const key of keys) {
    const idx = header.findIndex(
      (h, i) => !taken.has(i) && h.toLowerCase().includes(key.toLowerCase()),
    );
    if (idx >= 0) return idx;
  }
  return -1;
}

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 5000;

async function readRows(file: File) {
  if (file.size > MAX_IMPORT_BYTES) throw new Error("ไฟล์ใหญ่เกิน 5 MB");
  const isCsv = /\.(csv|txt)$/i.test(file.name);
  const wb = isCsv
    ? XLSX.read(await file.text(), { type: "string", raw: true })
    : XLSX.read(await file.arrayBuffer(), { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) throw new Error("ไฟล์นี้ไม่มีชีต");
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: "",
    raw: false,
    blankrows: true,
    range: 0,
  });
  if (grid.length > MAX_IMPORT_ROWS + 5) throw new Error(`รองรับสูงสุด ${MAX_IMPORT_ROWS.toLocaleString("th-TH")} แถว`);
  const rows = grid.map((r) => r.map((c) => String(c ?? "").trim().slice(0, 200)));
  if (rows.length === 0) throw new Error("ชีตนี้ว่างเปล่า");
  return rows;
}

export async function parseParticipantFile(file: File): Promise<ImportPreview> {
  const rows = await readRows(file);
  // find header row among the first 5 rows
  let headerRow = -1;
  let idCol = -1;
  let nameCol = -1;
  let deptCol = -1;
  let positionCol = -1;
  for (let r = 0; r < Math.min(5, rows.length); r++) {
    const taken = new Set<number>();
    const p = findCol(rows[r], POSITION_KEYS, taken);
    if (p >= 0) taken.add(p);
    // dept before name so "ชื่อเล่น" isn't grabbed as the name column
    const d = findCol(rows[r], DEPT_KEYS, taken);
    if (d >= 0) taken.add(d);
    const n = findCol(rows[r], NAME_KEYS, taken);
    if (n >= 0) taken.add(n);
    const i = findCol(rows[r], ID_KEYS, taken);
    if (n >= 0) {
      headerRow = r;
      nameCol = n;
      idCol = i;
      deptCol = d;
      positionCol = p;
      break;
    }
  }

  const headerFound = headerRow >= 0;
  if (!headerFound) {
    const width = Math.max(...rows.slice(0, 20).map((r) => r.length));
    if (width >= 4) [idCol, nameCol, positionCol, deptCol] = [0, 1, 2, 3];
    else if (width === 3) [idCol, nameCol, deptCol] = [0, 1, 2];
    else if (width === 2) [idCol, nameCol, deptCol] = [0, 1, -1];
    else [idCol, nameCol, deptCol] = [-1, 0, -1];
  }

  const header = headerFound ? rows[headerRow] : [];
  const label = (c: number, fallback: string) =>
    c < 0 ? "—" : headerFound ? header[c] || fallback : `Column ${c + 1}`;

  const seen = new Set<string>();
  const out: Participant[] = [];
  const generatedIds = new Set<string>();
  let skippedEmpty = 0;
  let duplicateCodes = 0;
  const entries = rows.slice(headerFound ? headerRow + 1 : 0);
  const occupied = new Set(entries.map((row) => normalizeParticipantCode(row[idCol] ?? "")));
  let nextCode = 1;
  for (const r of entries) {
    const name = nameCol >= 0 ? (r[nameCol] ?? "") : "";
    if (!name) {
      skippedEmpty++;
      continue;
    }
    let code = r[idCol] ?? "";
    const id = uid();
    if (!code) {
      generatedIds.add(id);
      do code = String(nextCode++).padStart(4, "0");
      while (occupied.has(normalizeParticipantCode(code)));
    }
    const identity = normalizeParticipantCode(code);
    if (seen.has(identity)) {
      duplicateCodes++;
      continue;
    }
    seen.add(identity);
    out.push({
      id,
      code,
      name,
      position: r[positionCol] ?? "",
      dept: deptCol >= 0 ? (r[deptCol] ?? "") : "",
    });
  }

  return {
    fileName: file.name,
    rows: out,
    skippedEmpty,
    duplicateCodes,
    generatedIds,
    mapping: {
      id: label(idCol, "ID"),
      name: label(nameCol, "Name"),
      position: label(positionCol, "Position"),
      dept: label(deptCol, "Department"),
    },
    headerFound,
  };
}

export function mergeParticipantImport(
  state: AppState,
  preview: ImportPreview,
  mode: "append" | "replace",
) {
  const nameKey = (person: Participant) =>
    person.name.trim().normalize("NFKC").toLowerCase().replace(/\s+/g, " ");
  const byCode = new Map(state.participants.map((p) => [normalizeParticipantCode(p.code), p]));
  const byName = new Map<string, Participant | null>();
  for (const person of state.participants) {
    const key = nameKey(person);
    byName.set(key, byName.has(key) ? null : person);
  }
  const incomingNames = new Map<string, number>();
  const explicitCodes = new Set<string>();
  for (const person of preview.rows) {
    const key = nameKey(person);
    incomingNames.set(key, (incomingNames.get(key) ?? 0) + 1);
    if (!preview.generatedIds.has(person.id)) explicitCodes.add(normalizeParticipantCode(person.code));
  }
  const reserved = new Set([
    ...byCode.keys(),
    ...explicitCodes,
  ]);
  const imported: Participant[] = [];
  let nextCode = 1;
  for (const person of preview.rows) {
    const generated = preview.generatedIds.has(person.id);
    const key = nameKey(person);
    let previous = byCode.get(normalizeParticipantCode(person.code));
    if (generated) {
      const candidate = incomingNames.get(key) === 1 ? byName.get(key) : undefined;
      previous = candidate && !explicitCodes.has(normalizeParticipantCode(candidate.code))
        ? candidate
        : undefined;
    }
    if (previous) {
      if (mode === "replace") imported.push({ ...person, id: previous.id, code: generated ? previous.code : person.code });
      continue;
    }
    let code = person.code;
    if (generated) {
      while (reserved.has(normalizeParticipantCode(code))) code = String(nextCode++).padStart(4, "0");
      reserved.add(normalizeParticipantCode(code));
    }
    imported.push({ ...person, code });
  }
  return mode === "replace"
    ? { ...state, participants: imported, pending: null }
    : { ...state, participants: [...state.participants, ...imported] };
}

function stamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

function fmtTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString("en-GB", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function exportMatches({ participants, matches }: AppState) {
  const people = new Map(participants.map((person) => [person.id, person]));
  const details = (id: string) => {
    const person = people.get(id);
    return [person?.code, person?.name, person?.dept];
  };
  const sheet = XLSX.utils.aoa_to_sheet([
    ["ลำดับ", "รหัสคนจับ", "คนจับฉลาก", "แผนกคนจับ", "รหัสเจ้าของของขวัญ", "ได้ของขวัญจาก", "แผนกเจ้าของของขวัญ", "เวลายืนยัน"],
    ...matches.map((m, i) => [i + 1, ...details(m.drawerId), ...details(m.giverId), fmtTime(m.at)]),
  ]);
  sheet["!cols"] = [8, 18, 32, 24, 22, 32, 24, 26].map((wch) => ({ wch }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "ผลจับฉลาก");
  XLSX.writeFile(book, `merry-christmas-gift-exchange-${stamp()}.xlsx`);
}

export function downloadTemplate() {
  const ws = XLSX.utils.aoa_to_sheet([
    ["ID", "Name", "Position", "Department"],
    ["EMP0001", "James Anderson", "Manager", "Accounting"],
    ["EMP0002", "Sarah Nguyen", "Designer", "Design"],
    ["EMP0003", "Daniel Thompson", "Officer", "IT"],
    ["EMP0004", "Olivia Martinez", "Officer", "HR"],
  ]);
  ws["!cols"] = [{ wch: 12 }, { wch: 30 }, { wch: 30 }, { wch: 24 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Participants");
  XLSX.writeFile(wb, "participants-template.xlsx");
}

export function exportParticipants(list: Participant[]) {
  const ws = XLSX.utils.aoa_to_sheet([
    ["ID", "Name", "Position", "Department"],
    ...list.map((p) => [p.code, p.name, p.position ?? "", p.dept]),
  ]);
  ws["!cols"] = [{ wch: 12 }, { wch: 30 }, { wch: 30 }, { wch: 24 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Participants");
  XLSX.writeFile(wb, `participants-${stamp()}.xlsx`);
}
