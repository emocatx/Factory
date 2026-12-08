"use client";

export function BotonImprimir({ className = "btn-primario min-h-11" }: { className?: string }) {
  return <button type="button" onClick={() => window.print()} className={className}>Imprimir etiquetas</button>;
}
