"use client";

import { Document, Image as PdfImage, Page, StyleSheet, Text, View, pdf } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/stylesheet";
import type { Budget, BudgetSettings } from "@/lib/types";
import { longDate, money, parseMarks, priceLine, termAmount } from "./budget-text";
import { GRAY, LetterheadFooter, LetterheadHeader, letterheadPage, printPdf, registerFonts } from "./letterhead";

// PDF del presupuesto con el diseño de los presupuestos del estudio (A4, Poppins).
// Se genera en el navegador: no pasa por ningún servicio externo.

const s = StyleSheet.create({
  nextDate: { position: "absolute", top: 36, right: 36, fontSize: 8.5, color: GRAY, fontWeight: 300 },
  recipient: { fontWeight: 600, marginBottom: 14 },
  p: { marginBottom: 14 },
  intro: { lineHeight: 1.5, textAlign: "justify", marginBottom: 12 },
  bold: { fontWeight: 600 },
  line: { lineHeight: 1.0 },
  section: { marginTop: 14 },
  include: { lineHeight: 1.0, marginBottom: 8 },
  signatures: { flexDirection: "row", justifyContent: "space-around", marginTop: 26 },
  signer: { alignItems: "center", width: 200 },
  signImage: { height: 64, objectFit: "contain", marginBottom: 6 },
  signBlank: { height: 64, width: 150, marginBottom: 6, borderBottomWidth: 0.6, borderColor: GRAY },
  signName: { fontWeight: 600, textTransform: "uppercase" },
  signTitle: { fontWeight: 600 },
});

/** Texto con **negrita** y __subrayado__ */
function Marked({ text, style }: { text: string; style?: Style }) {
  return (
    <Text style={style}>
      {parseMarks(text).map((p, i) => (
        <Text key={i} style={{ ...(p.bold ? { fontWeight: 600 } : {}), ...(p.underline ? { textDecoration: "underline" } : {}) }}>
          {p.text}
        </Text>
      ))}
    </Text>
  );
}

export function BudgetDocument({ budget: b, settings: t }: { budget: Budget; settings: BudgetSettings }) {
  const terms = b.payment_terms.filter((x) => x.label.trim() || x.percent);
  const includes = b.includes.filter((x) => x.trim());
  return (
    <Document title={`Presupuesto ${b.number || ""}`.trim()} author={t.studio_name} language="es">
      <Page size="A4" style={letterheadPage}>
        {/* Encabezado completo en la primera página; en las siguientes, solo la fecha */}
        <LetterheadHeader settings={t} date={longDate(b.issued_on)} />
        <Text style={s.nextDate} fixed render={({ pageNumber }) => (pageNumber > 1 ? longDate(b.issued_on) : "")} />

        {/* "Para": lo escrito a mano (ej.: "Sr. Nicolás") o, si está vacío, el cliente */}
        {(b.recipient.trim() || b.client_name.trim()) && <Text style={s.recipient}>{b.recipient.trim() || b.client_name.trim()}</Text>}
        {t.greeting.trim() && <Text style={s.p}>{t.greeting}</Text>}
        {b.intro.trim() && <Marked text={b.intro} style={s.intro} />}

        <View wrap={false}>
          <Text style={[s.line, s.bold]}>{priceLine(b)}</Text>
          {terms.length > 0 && (
            <>
              <Text style={s.line}>FORMA DE PAGO:</Text>
              {terms.map((x, i) => (
                <Text key={i} style={s.line}>
                  {x.percent}% {x.label.trim()}{b.price !== null ? ` (${money(termAmount(b.price, x.percent), b.currency)})` : ""}
                </Text>
              ))}
            </>
          )}
        </View>

        {includes.length > 0 && (
          <View style={s.section}>
            <Text style={[s.bold, { marginBottom: 8 }]}>El proyecto incluye:</Text>
            {includes.map((x, i) => <Marked key={i} text={`-${x.trim()}`} style={s.include} />)}
          </View>
        )}

        {b.excludes.trim() && (
          <Text style={[s.section, { fontStyle: "italic", textDecoration: "underline" }]}>{b.excludes}</Text>
        )}

        {(b.expenses_text.trim() || b.expenses_amount !== null) && (
          <Text style={[s.section, s.bold, { lineHeight: 1.0 }]}>
            <Text style={{ textDecoration: "underline" }}>Gastos:</Text>
            {` ${b.expenses_text.trim()}`}
            {b.expenses_amount !== null && (
              <>
                {b.expenses_text.trim() ? ", se estiman en " : " se estiman en "}
                <Text style={{ textDecoration: "underline" }}>{money(b.expenses_amount, b.currency)}</Text>
              </>
            )}
          </Text>
        )}

        {(b.wages_days !== null || b.wages_amount !== null) && (
          <Text style={[s.section, s.bold]}>
            <Text style={{ textDecoration: "underline" }}>Estimado de jornales:</Text>
            {b.wages_days !== null ? ` ${b.wages_days.toLocaleString("es-UY")} J` : ""}
            {b.wages_amount !== null ? `${b.wages_days !== null ? ";" : ""} aproximado ${money(b.wages_amount, b.currency)}` : ""}
          </Text>
        )}

        {b.note.trim() && (
          <Text style={[s.section, s.bold, { lineHeight: 1.0 }]}>
            <Text style={{ textDecoration: "underline" }}>Nota</Text>: {b.note.trim()}
          </Text>
        )}

        {/* Saludo y firmas siempre juntos */}
        <View wrap={false} style={{ marginTop: 30 }}>
          {t.closing.trim() && <Text>{t.closing}</Text>}
          {t.signers.length > 0 && (
            <View style={s.signatures}>
              {t.signers.map((sig, i) => (
                <View key={i} style={s.signer}>
                  {sig.image ? <PdfImage src={sig.image} style={s.signImage} /> : <View style={s.signBlank} />}
                  <Text style={s.signName}>{sig.name}</Text>
                  <Text style={s.signTitle}>{sig.title}</Text>
                </View>
              ))}
            </View>
          )}
        </View>

        <LetterheadFooter settings={t} />
      </Page>
    </Document>
  );
}

/** Nombre del archivo, como los del estudio: "2093.PRES.pdf" */
export const budgetFileName = (b: Budget) => `${(b.number || "presupuesto").replace(/[\\/:*?"<>|]/g, "-")}.PRES.pdf`;

/** Genera el PDF en el navegador */
export async function budgetPdfBlob(budget: Budget, settings: BudgetSettings): Promise<Blob> {
  registerFonts();
  return pdf(<BudgetDocument budget={budget} settings={settings} />).toBlob();
}

/** Descarga el PDF */
export async function downloadBudgetPdf(budget: Budget, settings: BudgetSettings) {
  const blob = await budgetPdfBlob(budget, settings);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = budgetFileName(budget);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Abre el PDF en una pestaña nueva para verlo antes de descargarlo */
export async function previewBudgetPdf(budget: Budget, settings: BudgetSettings, win: Window | null) {
  const blob = await budgetPdfBlob(budget, settings);
  const url = URL.createObjectURL(blob);
  if (win) win.location.href = url;
  else window.open(url, "_blank", "noopener");
}

/** Abre el cuadro de imprimir del navegador con el PDF (sin descargarlo) */
export async function printBudgetPdf(budget: Budget, settings: BudgetSettings) {
  printPdf(await budgetPdfBlob(budget, settings));
}
