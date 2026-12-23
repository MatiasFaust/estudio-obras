import { MessageCircle, Phone } from "lucide-react";
import { telUrl, whatsappUrl } from "@/lib/phone";
import type { Client } from "@/lib/types";

/** Teléfono del cliente, para llamarlo o escribirle por WhatsApp (nada si no tiene teléfono) */
export function ContactLinks({ client }: { client: Client | undefined }) {
  const tel = telUrl(client?.phone);
  const wa = whatsappUrl(client?.phone);
  if (!client?.phone || !tel) return null;
  return (
    <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
      <a href={tel} className="inline-flex items-center gap-1 tabular-nums hover:text-foreground hover:underline" aria-label={`Llamar a ${client.name}`}>
        <Phone className="size-3" aria-hidden /> {client.phone}
      </a>
      {wa && (
        <a href={wa} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-foreground hover:underline" aria-label={`Escribirle por WhatsApp a ${client.name}`}>
          <MessageCircle className="size-3" aria-hidden /> WhatsApp
        </a>
      )}
    </span>
  );
}
