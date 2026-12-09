import Link from "next/link";

/**
 * Tarjeta de acción del almacén (Alta de material, Entrada, Salida…): icono de color a la izquierda, título, texto
 * en azul y un botón circular gris con "+" o "−" abajo a la derecha. Es un botón entero, no solo el círculo.
 */
const TONOS = { ok: "bg-ok", azul: "bg-azul", paro: "bg-paro", alerta: "bg-alerta" } as const;

export function TarjetaAccion({ tono, icono, titulo, texto, signo = "+", onClick, href, deshabilitada }: {
  tono: keyof typeof TONOS; icono: React.ReactNode; titulo: string; texto: string; signo?: "+" | "−" | "±";
  /** Abre una ventana (botón) o va a otra vista (enlace): una de las dos. */
  onClick?: () => void; href?: string; deshabilitada?: boolean;
}) {
  const clase = "caja-panel relative flex min-h-[104px] w-full cursor-pointer items-start gap-3.5 p-5 pr-16 text-left disabled:cursor-not-allowed disabled:opacity-60";
  const Envoltura = ({ children }: { children: React.ReactNode }) => href
    ? <Link href={href} scroll={false} className={clase}>{children}</Link>
    : <button type="button" onClick={onClick} disabled={deshabilitada} className={clase}>{children}</button>;
  return (
    <Envoltura>
      <span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-sobre-azul ${TONOS[tono]}`}>{icono}</span>
      <span className="min-w-0">
        <span className="block text-[17px] font-semibold leading-tight text-tinta">{titulo}</span>
        <span className="mt-1 block text-[13px] leading-snug text-enlace">{texto}</span>
      </span>
      <span aria-hidden="true" className="absolute bottom-4 right-4 flex h-9 w-9 items-center justify-center rounded-full bg-papel text-[20px] leading-none text-tinta">{signo}</span>
    </Envoltura>
  );
}
