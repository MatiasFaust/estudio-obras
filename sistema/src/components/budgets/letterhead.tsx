"use client";

import { Circle, Font, Image as PdfImage, Path, Rect, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import type { BudgetSettings } from "@/lib/types";
import { DEFAULT_LOGO } from "./budget-text";

// La hoja membretada del estudio (A4, Poppins): encabezado y pie, con los datos de la plantilla.
// La usan el presupuesto y la ficha de tareas.

let fontsReady = false;
export function registerFonts() {
  if (fontsReady) return;
  const base = `${window.location.origin}/fonts/poppins`;
  Font.register({
    family: "Poppins",
    fonts: [
      { src: `${base}/Poppins-Light.ttf`, fontWeight: 300 },
      { src: `${base}/Poppins-Regular.ttf`, fontWeight: 400 },
      { src: `${base}/Poppins-Italic.ttf`, fontWeight: 400, fontStyle: "italic" },
      { src: `${base}/Poppins-Medium.ttf`, fontWeight: 500 },
      { src: `${base}/Poppins-SemiBold.ttf`, fontWeight: 600 },
      { src: `${base}/Poppins-Bold.ttf`, fontWeight: 700 },
    ],
  });
  // Sin cortar palabras con guiones
  Font.registerHyphenationCallback((word) => [word]);
  fontsReady = true;
}

export const INK = "#111111";
export const GRAY = "#555555";

const s = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "flex-end", marginBottom: 22 },
  // Logo: 48 de alto, el ancho según la imagen
  logoImage: { height: 48, maxWidth: 160, objectFit: "contain", marginRight: 8 },
  studio: { flexGrow: 1, justifyContent: "space-between", height: 48 },
  studioName: { fontSize: 11, fontWeight: 600, marginTop: -1 },
  small: { fontSize: 8.5, color: GRAY, fontWeight: 300 },
  date: { fontSize: 8.5, color: GRAY, fontWeight: 300, textAlign: "right" },
  footer: { position: "absolute", left: 36, right: 36, bottom: 30, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" },
  footerLeft: { gap: 2 },
  footerName: { fontSize: 8.5, marginBottom: 2 },
  footerLine: { flexDirection: "row", alignItems: "center", gap: 4 },
  footerText: { fontSize: 7.5, color: GRAY, fontWeight: 300 },
  partner: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 3 },
  partnerName: { fontSize: 7.5, textAlign: "right" },
  partnerText: { alignItems: "flex-end" },
  partnerRow: { flexDirection: "row", justifyContent: "flex-end", gap: 5 },
  partnerLine: { fontSize: 5.5, color: GRAY },
  partnerLogo: { width: 20, height: 20 },
});

/** Hoja A4 con lugar abajo para el pie */
export const letterheadPage = StyleSheet.create({
  page: { fontFamily: "Poppins", fontSize: 11, color: INK, paddingTop: 36, paddingBottom: 96, paddingHorizontal: 36 },
}).page;

type IconKind = "ig" | "mail" | "phone" | null;
/** Qué ícono lleva una línea de contacto: "@usuario" es Instagram, un correo, o un teléfono */
const iconKind = (text: string): IconKind =>
  text.startsWith("@") ? "ig" : text.includes("@") ? "mail" : /\d{6,}/.test(text.replace(/\s/g, "")) ? "phone" : null;
/** En Instagram se muestra el usuario sin la "@" (el ícono ya lo indica) */
const iconText = (text: string) => (text.startsWith("@") ? text.slice(1) : text);

/** Íconos chicos del pie (Instagram, teléfono, correo) */
function LineIcon({ kind, size = 7 }: { kind: IconKind; size?: number }) {
  if (!kind) return null;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {kind === "ig" && (
        <>
          <Rect x="2" y="2" width="20" height="20" rx="5" stroke={GRAY} strokeWidth={2} fill="none" />
          <Circle cx="12" cy="12" r="4" stroke={GRAY} strokeWidth={2} fill="none" />
          <Circle cx="17.5" cy="6.5" r="1.2" fill={GRAY} />
        </>
      )}
      {kind === "mail" && (
        <>
          <Rect x="2" y="4" width="20" height="16" rx="2" stroke={GRAY} strokeWidth={2} fill="none" />
          <Path d="M2 6l10 7 10-7" stroke={GRAY} strokeWidth={2} fill="none" />
        </>
      )}
      {kind === "phone" && (
        <Path
          d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.8 2z"
          stroke={GRAY} strokeWidth={2} fill="none"
        />
      )}
    </Svg>
  );
}

/** Logo, datos del estudio y fecha: va en la primera página */
export function LetterheadHeader({ settings: t, date }: { settings: BudgetSettings; date: string }) {
  return (
    <View style={s.header}>
      {/* El logo subido en la plantilla o, si no hay, el logo RF del estudio */}
      <PdfImage src={t.logo ?? `${window.location.origin}${DEFAULT_LOGO}`} style={s.logoImage} />
      <View style={s.studio}>
        <Text style={s.studioName}>{t.studio_name}</Text>
        <Text style={s.small}>{t.tagline}</Text>
        <Text style={s.small}>{t.address}</Text>
      </View>
      <Text style={s.date}>{date}</Text>
    </View>
  );
}

/** Pie con los contactos del estudio: en todas las páginas */
export function LetterheadFooter({ settings: t }: { settings: BudgetSettings }) {
  return (
    <View style={s.footer} fixed>
      <View style={s.footerLeft}>
        <Text style={s.footerName}>{t.studio_name}</Text>
        {t.footer.lines.filter((l) => l.trim()).map((l, i) => (
          <View key={i} style={s.footerLine}>
            <LineIcon kind={iconKind(l)} />
            <Text style={s.footerText}>{iconText(l)}</Text>
          </View>
        ))}
      </View>
      <View>
        {t.footer.partners.map((p, i) => (
          <View key={i} style={s.partner}>
            <View style={s.partnerText}>
              <Text style={s.partnerName}>{p.name}</Text>
              {/* Instagram en su renglón; correo y teléfono juntos en otro, como en los presupuestos del estudio */}
              {[p.lines.filter((l) => l.trim() && iconKind(l) === "ig"), p.lines.filter((l) => l.trim() && iconKind(l) !== "ig")]
                .filter((row) => row.length)
                .map((row, j) => (
                  <View key={j} style={s.partnerRow}>
                    {row.map((l, k) => (
                      <View key={k} style={[s.footerLine, { gap: 1.5 }]}>
                        <LineIcon kind={iconKind(l)} size={5.5} />
                        <Text style={s.partnerLine}>{iconText(l)}</Text>
                      </View>
                    ))}
                  </View>
                ))}
            </View>
            {p.logo ? <PdfImage src={p.logo} style={s.partnerLogo} /> : null}
          </View>
        ))}
      </View>
    </View>
  );
}

/** Abre el cuadro de imprimir del navegador con un PDF (sin descargarlo) */
export function printPdf(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  frame.src = url;
  frame.onload = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    // Se limpia después: el cuadro de imprimir necesita el documento abierto
    setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 60_000);
  };
  document.body.append(frame);
}
