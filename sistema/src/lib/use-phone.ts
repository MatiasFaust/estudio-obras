"use client";

import { useSyncExternalStore } from "react";

/** Pantallas angostas (celular): el mismo corte que `md:` en los estilos */
const QUERY = "(max-width: 47.99rem)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/** true en el celular: las listas largas se muestran como tarjetas en lugar de tablas */
export const usePhone = () => useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
