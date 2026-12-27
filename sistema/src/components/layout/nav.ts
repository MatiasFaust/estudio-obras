import {
  Banknote, Building2, CalendarClock, ClipboardCheck, FolderOpen, Home, KeyRound, LayoutDashboard, Lightbulb, Map, Users, type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Solo para administradores del área (información financiera) */
  adminOnly?: boolean;
  /** Solo para el equipo del estudio (administradores y arquitectos) */
  staffOnly?: boolean;
}

/** Las dos áreas del sistema: el estudio de arquitectura y el de desarrollo (casas en alquiler) */
export type Area = "arquitectura" | "desarrollo";

export const AREAS: Record<Area, { label: string; short: string; home: string; subtitle: string; detail: string; logo: string }> = {
  arquitectura: {
    label: "Estudio de arquitectura", short: "Arquitectura", home: "/", subtitle: "Gestión · Paysandú",
    detail: "Obras, clientes y presupuestos", logo: "/logos/arquitectura.png",
  },
  desarrollo: {
    label: "Estudio de desarrollo", short: "Desarrollo", home: "/desarrollo", subtitle: "Casas en alquiler",
    detail: "Casas y terrenos en alquiler", logo: "/logos/desarrollo.png",
  },
};

export { areaChosen, CHOOSE_AREA, markAreaChosen } from "@/lib/areas";

export const areaOf = (pathname: string): Area =>
  pathname === "/desarrollo" || pathname.startsWith("/desarrollo/") ? "desarrollo" : "arquitectura";

// En el orden que pidió el estudio: Panel, Presupuestos, Expedientes, Documentos, Obras (y su mapa), Clientes. Después, lo demás
export const NAV: NavItem[] = [
  { href: "/", label: "Panel", icon: LayoutDashboard },
  { href: "/pagos", label: "Presupuestos", icon: Banknote, adminOnly: true },
  { href: "/expedientes", label: "Expedientes", icon: FolderOpen, adminOnly: true },
  { href: "/documentos", label: "Documentos", icon: ClipboardCheck, staffOnly: true },
  { href: "/obras", label: "Obras", icon: Building2 },
  { href: "/mapa", label: "Mapa de obras", icon: Map },
  { href: "/clientes", label: "Clientes", icon: Users },
  { href: "/horas", label: "Horas de trabajo", icon: CalendarClock, adminOnly: true },
  { href: "/ideas", label: "Ideas del estudio", icon: Lightbulb },
];

export const NAV_DEV: NavItem[] = [
  { href: "/desarrollo", label: "Panel", icon: LayoutDashboard },
  { href: "/desarrollo/mapa", label: "Mapa de propiedades", icon: Map },
  { href: "/desarrollo/propiedades", label: "Propiedades", icon: Home },
  { href: "/desarrollo/inquilinos", label: "Inquilinos", icon: Users, adminOnly: true },
  { href: "/desarrollo/cobros", label: "Alquileres y cobros", icon: KeyRound, adminOnly: true },
];

export const isActive = (pathname: string, href: string) =>
  href === "/" || href === "/desarrollo" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
