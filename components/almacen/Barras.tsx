/**
 * Barras agrupadas sencillas (dos series por categoría) para los indicadores del almacén. Hecha con cajas, sin
 * librería: la altura sale del valor mayor. Cada barra lleva su cifra y hay una tabla oculta para lectores de pantalla.
 */
export function Barras({ datos, serieA, serieB, titulo, formato = (n) => String(n) }: {
  datos: { etiqueta: string; a: number; b: number }[]; serieA: string; serieB: string; titulo: string;
  /** Cómo se escribe cada cifra (piezas tal cual; dinero corto, por ejemplo). */
  formato?: (n: number) => string;
}) {
  const max = Math.max(1, ...datos.flatMap((d) => [d.a, d.b]));
  const alto = (v: number) => `${Math.max(v > 0 ? 3 : 0, Math.round((v / max) * 100))}%`;
  return (
    <figure>
      <figcaption className="sr-only">{titulo}</figcaption>
      <div className="flex h-56 items-end gap-3 overflow-x-auto border-b border-borde px-1 pb-0 pt-6" role="img" aria-label={`${titulo}: ${datos.map((d) => `${d.etiqueta} ${formato(d.a)} y ${formato(d.b)}`).join("; ")}`}>
        {datos.map((d) => (
          <div key={d.etiqueta} className="flex h-full min-w-14 flex-1 flex-col justify-end">
            <div className="flex h-full items-end justify-center gap-1">
              <div className="flex h-full w-full max-w-9 flex-col justify-end"><span className="mb-1 text-center text-[11px] tabular-nums text-suave">{d.a ? formato(d.a) : ""}</span><div className="rounded-t-[10px] bg-azul" style={{ height: alto(d.a) }} /></div>
              <div className="flex h-full w-full max-w-9 flex-col justify-end"><span className="mb-1 text-center text-[11px] tabular-nums text-suave">{d.b ? formato(d.b) : ""}</span><div className="rounded-t-[10px] bg-ok" style={{ height: alto(d.b) }} /></div>
            </div>
          </div>
        ))}
      </div>
      <div className="flex gap-3 overflow-x-auto px-1 pt-2">
        {datos.map((d) => <p key={d.etiqueta} className="min-w-14 flex-1 text-center text-[11px] text-suave">{d.etiqueta}</p>)}
      </div>
      <p className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-suave">
        <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-azul" aria-hidden="true" />{serieA}</span>
        <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-ok" aria-hidden="true" />{serieB}</span>
      </p>
    </figure>
  );
}
