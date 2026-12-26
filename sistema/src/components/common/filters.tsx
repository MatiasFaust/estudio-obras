"use client";

import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { usePhone } from "@/lib/use-phone";

/**
 * Filtros de una lista. En la computadora se ven todos en fila; en el celular quedan detrás de un
 * solo botón, que dice cuántos hay puestos, y se abren desde abajo.
 */
export function Filters({ count, onClear, result, children }: {
  /** Cuántos filtros hay puestos */
  count: number;
  onClear: () => void;
  /** Lo que queda con los filtros puestos, ej.: "12 presupuestos" */
  result: string;
  children: React.ReactNode;
}) {
  const phone = usePhone();
  if (!phone) return children;

  return (
    <Sheet>
      <SheetTrigger render={<Button variant={count ? "default" : "outline"} className="h-9 shrink-0"><SlidersHorizontal /> Filtros{count > 0 && ` (${count})`}</Button>} />
      <SheetContent side="bottom" showCloseButton={false} className="max-h-[85dvh] gap-0 overflow-y-auto rounded-t-2xl pb-[env(safe-area-inset-bottom)]">
        <SheetHeader className="pb-2">
          <SheetTitle>Filtros</SheetTitle>
          <SheetDescription aria-live="polite">{result}</SheetDescription>
        </SheetHeader>
        <div className="grid gap-2 px-4 [&_[data-slot=button]]:h-10 [&_[data-slot=button]]:w-full [&_[data-slot=select-trigger]]:h-10 [&_[data-slot=select-trigger]]:w-full">
          {children}
        </div>
        <SheetFooter className="flex-row">
          <Button variant="outline" className="h-10 flex-1" disabled={!count} onClick={onClear}>Borrar filtros</Button>
          <SheetClose render={<Button className="h-10 flex-1">Ver {result}</Button>} />
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
