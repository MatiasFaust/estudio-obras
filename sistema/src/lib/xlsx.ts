import { strToU8, zipSync, type Zippable } from "fflate";

// Arma un archivo de Excel (.xlsx) en el navegador: un .xlsx es un zip con un XML por hoja.
// Solo lo que hace falta para la copia de seguridad: texto, números, montos y fechas.

export type Cell = string | number | null | undefined;

export interface Column {
  header: string;
  /** Ancho, en caracteres */
  width: number;
  /** "date" recibe "2026-12-23" y "datetime" una fecha con hora (ISO); quedan como fechas de Excel, en hora local */
  type?: "text" | "wrap" | "number" | "money" | "date" | "datetime";
}

export interface Sheet {
  /** Hasta 31 caracteres, sin : \ / ? * [ ] */
  name: string;
  columns: Column[];
  rows: Cell[][];
  /** Deja fija la fila de títulos y agrega los filtros */
  table?: boolean;
}

export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
/** Lo máximo que entra en una celda de Excel */
export const CELL_MAX = 32_767;

const HEADER_STYLE = 1;
/** Posición de cada tipo en <cellXfs> (ver STYLES) */
const STYLE: Record<NonNullable<Column["type"]>, number> = { text: 0, wrap: 2, number: 0, money: 3, date: 4, datetime: 5 };

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/><numFmt numFmtId="166" formatCode="dd/mm/yyyy\\ hh:mm"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDDE3EA"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left" vertical="top"/></xf>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left" vertical="top"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/** Texto para el XML: sin los caracteres que Excel no acepta (y sin que "_x0041_" se lea como una letra) */
function xml(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/_(?=x[0-9a-f]{4}_)/gi, "_x005F_")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** 0 → "A", 26 → "AA" */
export function columnName(index: number): string {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

/** Fecha como la guarda Excel: días desde el 30-12-1899 (null si no es una fecha) */
function excelDate(value: string, withTime: boolean): number | null {
  let ms: number;
  if (withTime) {
    const d = new Date(value);
    ms = d.getTime() - d.getTimezoneOffset() * 60_000;
  } else {
    ms = Date.parse(`${value.slice(0, 10)}T00:00:00Z`);
  }
  const days = ms / 86_400_000 + 25_569;
  return Number.isFinite(days) && days >= 1 ? days : null;
}

function cellXml(ref: string, value: Cell, type: Column["type"] = "text"): string {
  if (value === null || value === undefined || value === "") return "";
  const date = typeof value === "string" && (type === "date" || type === "datetime") ? excelDate(value, type === "datetime") : null;
  const num = typeof value === "number" ? value : date;
  if (num !== null && Number.isFinite(num)) return `<c r="${ref}" s="${STYLE[type]}"><v>${num}</v></c>`;
  const text = String(value);
  const fits = text.length > CELL_MAX ? `${text.slice(0, CELL_MAX - 1)}…` : text;
  const style = date === null && (type === "date" || type === "datetime") ? STYLE.text : STYLE[type];
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(fits)}</t></is></c>`;
}

const lastCell = (s: Sheet) => `${columnName(s.columns.length - 1)}${s.rows.length + 1}`;

function sheetXml(s: Sheet, first: boolean): string {
  const out = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    `<dimension ref="A1:${lastCell(s)}"/>`,
    `<sheetViews><sheetView${first ? ' tabSelected="1"' : ""} workbookViewId="0">`,
    s.table ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/>' : "",
    '</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>',
    ...s.columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`),
    "</cols><sheetData>",
    `<row r="1">${s.columns.map((c, i) => cellXml(`${columnName(i)}1`, c.header).replace(' s="0"', ` s="${HEADER_STYLE}"`)).join("")}</row>`,
  ];
  s.rows.forEach((row, r) => {
    out.push(`<row r="${r + 2}">${row.map((v, i) => cellXml(`${columnName(i)}${r + 2}`, v, s.columns[i]?.type)).join("")}</row>`);
  });
  out.push("</sheetData>", s.table ? `<autoFilter ref="A1:${lastCell(s)}"/>` : "", "</worksheet>");
  return out.join("");
}

/** El archivo de Excel, listo para guardar */
export function buildXlsx(sheets: Sheet[]): Uint8Array<ArrayBuffer> {
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const pkg = "http://schemas.openxmlformats.org/package/2006";
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const filters = sheets
    .map((s, i) => (s.table
      ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xml(s.name)}'!$A$1:$${columnName(s.columns.length - 1)}$${s.rows.length + 1}</definedName>`
      : ""))
    .join("");
  const files: Zippable = {
    "[Content_Types].xml": strToU8(`${head}<Types xmlns="${pkg}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`),
    "_rels/.rels": strToU8(`${head}<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    "xl/workbook.xml": strToU8(`${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>${filters ? `<definedNames>${filters}</definedNames>` : ""}</workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`${head}<Relationships xmlns="${pkg}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`),
    "xl/styles.xml": strToU8(STYLES),
  };
  sheets.forEach((s, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(s, i === 0));
  });
  return zipSync(files, { level: 6 });
}
