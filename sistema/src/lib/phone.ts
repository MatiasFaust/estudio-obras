/** Teléfonos de Uruguay: enlaces para llamar y para escribir por WhatsApp */

/** Si hay varios números ("099 123 456 / 4722 1111"), cada uno por separado */
const numbers = (phone: string) => phone.split(/[/,;]| y | o /).map((p) => p.trim()).filter((p) => /\d{6,}/.test(p.replace(/\D/g, "")));

/** Enlace para llamar al primer número */
export function telUrl(phone: string | null | undefined): string | null {
  const first = phone ? numbers(phone)[0] : undefined;
  return first ? `tel:${first.replace(/[^\d+]/g, "")}` : null;
}

/** Enlace de WhatsApp al primer celular (09X XXX XXX, con o sin +598); los fijos no tienen WhatsApp */
export function whatsappUrl(phone: string | null | undefined): string | null {
  for (const n of phone ? numbers(phone) : []) {
    let d = n.replace(/\D/g, "");
    if (d.startsWith("598")) d = d.slice(3);
    if (/^0?9\d{7}$/.test(d)) return `https://wa.me/598${d.replace(/^0/, "")}`;
  }
  return null;
}
