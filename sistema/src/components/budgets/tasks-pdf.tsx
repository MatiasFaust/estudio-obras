"use client";

import { Document, Page, Path, StyleSheet, Svg, Text, View, pdf } from "@react-pdf/renderer";
import { format } from "date-fns";
import { checklistProgress } from "@/components/documents/checklist";
import type { BudgetSettings, ChecklistItem } from "@/lib/types";
import { longDate } from "./budget-text";
import { GRAY, INK, LetterheadFooter, LetterheadHeader, letterheadPage, registerFonts } from "./letterhead";

// Ficha de tareas de un presupuesto: la hoja membretada con los datos del cliente y del padrón y todas sus check lists.
// No lleva honorarios ni pagos, porque puede ir a la obra o a la Intendencia.

export interface TasksSheet {
  /** Ej.: "Presupuesto 2094" */
  subtitle: string;
  client: string;
  /** Datos para la ficha; los vacíos no se muestran. `wide` ocupa todo el ancho */
  facts: { label: string; value: string; wide?: boolean }[];
  /** "Tareas" y las otras pestañas, cada una con sus listas */
  groups: { name: string; lists: { id: string; title: string; items: ChecklistItem[] }[] }[];
}

const s = StyleSheet.create({
  nextHead: { position: "absolute", top: 16, left: 36, right: 36, fontSize: 8, color: GRAY, fontWeight: 300, textAlign: "right" },
  titleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 8 },
  title: { fontSize: 15, fontWeight: 600 },
  subtitle: { fontSize: 11, fontWeight: 600 },
  facts: { flexDirection: "row", flexWrap: "wrap", borderTopWidth: 0.8, borderBottomWidth: 0.8, borderColor: INK, paddingTop: 7, paddingBottom: 3 },
  fact: { width: "50%", paddingRight: 12, marginBottom: 4 },
  factWide: { width: "100%" },
  label: { fontSize: 7.5, color: GRAY },
  value: { fontSize: 10 },
  progress: { marginTop: 8, fontSize: 9, color: GRAY },
  group: { marginTop: 12, fontSize: 12, fontWeight: 600 },
  listHead: { marginTop: 10, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", borderBottomWidth: 0.6, borderColor: GRAY, paddingBottom: 2, marginBottom: 4 },
  listTitle: { fontSize: 11, fontWeight: 600, flexShrink: 1, paddingRight: 12 },
  count: { fontSize: 8, color: GRAY },
  section: { marginTop: 4, marginBottom: 3, fontSize: 8.5, fontWeight: 600, textTransform: "uppercase" },
  item: { flexDirection: "row", gap: 7, marginBottom: 3 },
  box: { width: 10, height: 10, marginTop: 2, borderWidth: 0.8, borderColor: INK, borderRadius: 1.5, flexShrink: 0 },
  itemText: { flex: 1, fontSize: 10, lineHeight: 1.25 },
});

/** Cada ítem con los títulos de sección que tiene arriba: así un título nunca queda solo al final de la hoja */
function blocks(items: ChecklistItem[]): ChecklistItem[][] {
  const out: ChecklistItem[][] = [];
  let open: ChecklistItem[] = [];
  for (const item of items) {
    open.push(item);
    if (!item.heading) {
      out.push(open);
      open = [];
    }
  }
  return open.length ? [...out, open] : out;
}

function Item({ item }: { item: ChecklistItem }) {
  if (item.heading) return <Text style={s.section}>{item.text}</Text>;
  return (
    <View style={s.item}>
      <View style={s.box}>
        {item.done && (
          <Svg viewBox="0 0 24 24" style={{ width: 8.4, height: 8.4 }}>
            <Path d="M4 12.5l5.5 5.5L20 6.5" stroke={INK} strokeWidth={3.4} fill="none" />
          </Svg>
        )}
      </View>
      <Text style={s.itemText}>{item.text}</Text>
    </View>
  );
}

function TasksDocument({ sheet, settings }: { sheet: TasksSheet; settings: BudgetSettings }) {
  const lists = sheet.groups.flatMap((g) => g.lists);
  const { done, total } = checklistProgress(lists.flatMap((l) => l.items));
  return (
    <Document title={["Ficha de tareas", sheet.subtitle, sheet.client].filter(Boolean).join(" - ")} author={settings.studio_name} language="es">
      <Page size="A4" style={letterheadPage}>
        <LetterheadHeader settings={settings} date={longDate(format(new Date(), "yyyy-MM-dd"))} />
        {/* En las otras hojas, de quién es y qué número de hoja, por si se separan */}
        <Text
          style={s.nextHead}
          fixed
          render={({ pageNumber, totalPages }) => (pageNumber > 1 ? [sheet.subtitle, sheet.client, `Hoja ${pageNumber} de ${totalPages}`].filter(Boolean).join("  ·  ") : "")}
        />

        <View style={s.titleRow}>
          <Text style={s.title}>Ficha de tareas</Text>
          <Text style={s.subtitle}>{sheet.subtitle}</Text>
        </View>
        <View style={s.facts}>
          {sheet.facts.filter((f) => f.value.trim()).map((f) => (
            <View key={f.label} style={f.wide ? [s.fact, s.factWide] : s.fact}>
              <Text style={s.label}>{f.label}</Text>
              <Text style={s.value}>{f.value}</Text>
            </View>
          ))}
        </View>
        {total > 0 && <Text style={s.progress}>{`Hechas ${done} de ${total} tareas`}</Text>}

        {sheet.groups.map((g) => g.lists.map((l, i) => {
          const p = checklistProgress(l.items);
          const [first = [], ...rest] = blocks(l.items);
          return (
            <View key={l.id}>
              {/* El título de la lista siempre va junto con su primer ítem */}
              <View wrap={false}>
                {/* El nombre de la pestaña, solo si hay listas en más de una */}
                {i === 0 && sheet.groups.length > 1 && <Text style={s.group}>{g.name}</Text>}
                <View style={s.listHead}>
                  <Text style={s.listTitle}>{l.title || "Lista"}</Text>
                  <Text style={s.count}>{p.total > 0 ? `${p.done} de ${p.total}` : ""}</Text>
                </View>
                {first.map((item) => <Item key={item.id} item={item} />)}
              </View>
              {rest.map((block) => (
                <View key={block[0].id} wrap={false}>{block.map((item) => <Item key={item.id} item={item} />)}</View>
              ))}
            </View>
          );
        }))}

        <LetterheadFooter settings={settings} />
      </Page>
    </Document>
  );
}

export async function tasksPdfBlob(sheet: TasksSheet, settings: BudgetSettings): Promise<Blob> {
  registerFonts();
  return pdf(<TasksDocument sheet={sheet} settings={settings} />).toBlob();
}
