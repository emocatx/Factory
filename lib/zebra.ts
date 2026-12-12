/**
 * Cliente de Zebra Browser Print (programa gratuito de Zebra que corre en la computadora y habla con la impresora).
 * La página le habla por la dirección local del propio equipo, así que no sale nada a internet. Se prueba primero http
 * (Chrome y Edge lo permiten desde una página https porque es localhost) y luego https (Firefox y Safari).
 */
export type Impresora = { name: string; uid: string; connection: string; deviceType: string; version: number; provider: string; manufacturer: string };

const BASES = ["http://localhost:9100", "https://localhost:9101"];

async function pedir(ruta: string, init?: RequestInit): Promise<Response> {
  let ultimo: unknown = new Error("sin respuesta");
  for (const b of BASES) {
    try {
      const r = await fetch(b + ruta, { ...init, signal: AbortSignal.timeout(4000) });
      if (r.ok) return r;
      ultimo = new Error(`HTTP ${r.status}`);
    } catch (e) { ultimo = e; }
  }
  throw ultimo;
}

const esImpresora = (x: unknown): x is Impresora =>
  !!x && typeof x === "object" && typeof (x as Impresora).uid === "string" && typeof (x as Impresora).name === "string";

/** Impresoras que ve Zebra Browser Print. Lanza si el programa no está abierto. */
export async function listarImpresoras(): Promise<Impresora[]> {
  const r = await pedir("/available");
  const j = (await r.json().catch(() => null)) as { printer?: unknown[] } | null;
  const lista = (j?.printer ?? []).filter(esImpresora).filter((p) => !p.deviceType || p.deviceType === "printer");
  if (lista.length) return lista;
  // Algunas versiones solo responden con la predeterminada.
  const d = await pedir("/default?type=printer").then((x) => x.json()).catch(() => null);
  return esImpresora(d) ? [d] : [];
}

/** Manda el ZPL a la impresora. */
export async function imprimirZpl(impresora: Impresora, zpl: string): Promise<void> {
  await pedir("/write", { method: "POST", body: JSON.stringify({ device: impresora, data: zpl }) });
}
