import { diaMx, finDeMes, folioTexto, LINEAMIENTOS, materialesPara, semanaIso, ETIQUETA_PERIODO, type HojaRuta } from "@/lib/hojasRuta";

export type EquipoHoja = { nombre_equipo: string; sap_id: string | null; serie: string | null; clave_id: string | null; fabricante: string | null };

const Rotulo = ({ children }: { children: React.ReactNode }) => (
  <h3 className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.2em]">
    <span className="h-px w-6 bg-tinta" />{children}
  </h3>
);

/**
 * La hoja de ruta de un equipo: encabezado con los datos del equipo, seguridad, materiales, rutina por sistemas,
 * observaciones, mano de obra y firmas. Se dibuja igual en pantalla y en papel (en papel, sobre blanco).
 * Sin SAP, el campo «N° SAP» lleva la clave interna que el plan le dio al cargarse.
 */
export function HojaImpresa({ hoja, equipo, fecha, folio }: { hoja: HojaRuta; equipo: EquipoHoja; fecha: string; folio: number | null }) {
  const c = hoja.contenido;
  const sap = equipo.sap_id?.trim() || equipo.clave_id?.trim() || "—";
  const serie = equipo.serie?.trim() || "—";
  const inicio = `${fecha.slice(0, 7)}-01`, fin = finDeMes(fecha);
  const nombreTipo = new Map(c.tipos);
  const materiales = materialesPara(c.materiales, equipo.fabricante);
  const conCodigo = materiales.some((m) => m.codigo);
  return (
    <article className="hoja-ruta mx-auto w-full min-w-[720px] max-w-[820px] bg-panel p-8 text-tinta print:min-w-0 print:max-w-none print:p-0">
      <table className="w-full border-collapse">
        <thead>
          <tr><td>
            <div className="flex items-center justify-between border-b border-tinta pb-2 font-mono text-[10px] uppercase">
              <span className="font-semibold">Mantenimiento preventivo · {ETIQUETA_PERIODO[hoja.periodo]}</span>
              <span>Hoja de ruta</span>
              <span>Folio <b>{folio ? folioTexto(folio) : "HRMP-······"}</b></span>
            </div>
          </td></tr>
        </thead>
        <tbody><tr><td className="pt-5">
          <div className="flex items-start justify-between gap-4">
            <h2 className="text-[28px] font-semibold leading-tight tracking-tight">{equipo.nombre_equipo}</h2>
            <span className="mt-1 border-2 border-tinta px-2 py-0.5 font-mono text-[15px] font-semibold">{hoja.periodo}</span>
          </div>

          <div className="mt-4 grid grid-cols-[minmax(0,5fr)_minmax(0,6fr)] gap-6">
            <div>
              {hoja.imagen && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={hoja.imagen} alt="" className="w-full" />
              )}
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                {c.leyenda.map(([n, t]) => (
                  <li key={n} className="flex items-center gap-1.5">
                    <span className="grid h-4 w-4 place-items-center rounded-full bg-tinta text-[10px] font-semibold text-sobre-tinta">{n}</span>{t}
                  </li>
                ))}
              </ul>
            </div>
            <dl className="self-start border-t border-tinta text-[13px]">
              {[
                ["N° SAP", sap], ["N° de serie", serie],
                ["Periodo", `DEL ${diaMx(inicio)} AL ${diaMx(fin)}`], ["Vence", diaMx(fin).replaceAll("/", " / ")], ["Semana", String(semanaIso(fecha))],
              ].map(([k, v]) => (
                <div key={k} className="grid grid-cols-[110px_1fr] items-baseline border-b border-borde py-2">
                  <dt className="font-mono text-[11px] uppercase text-suave">{k}</dt>
                  <dd className="font-mono text-[15px] font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
          </div>

          <section className="mt-6 break-inside-avoid">
            <div className="flex items-baseline gap-4"><span className="font-mono text-[34px] font-extralight leading-none">00</span>
              <div><Rotulo>Antes de comenzar</Rotulo>
                <p className="mt-1 text-[12px] text-suave">Lee los lineamientos de seguridad y confirma tu equipo de protección personal.</p></div></div>
            <div className="mt-3 grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] border-t-2 border-tinta bg-panel-2">
              <div className="p-4">
                <p className="mb-2 font-mono text-[10px] uppercase text-suave">Lineamientos de seguridad</p>
                <ol className="space-y-2 text-[12px]">
                  {LINEAMIENTOS.map((t, i) => <li key={i} className="flex gap-3 border-b border-borde pb-2 last:border-0"><span className="font-mono text-suave">{String(i + 1).padStart(2, "0")}</span>{t}</li>)}
                </ol>
              </div>
              <div className="border-l border-borde p-4">
                <p className="mb-2 font-mono text-[10px] uppercase text-suave">EPP obligatorio</p>
                <ul className="space-y-1.5 text-[12px]">
                  {c.epp.map((t) => <li key={t} className="flex items-center gap-2"><span className="h-3.5 w-3.5 shrink-0 border border-tinta" />{t}</li>)}
                  <li className="mt-2 flex items-center gap-2 border-t border-tinta pt-2 text-[11px]"><span className="h-3.5 w-3.5 shrink-0 border border-tinta" />El personal leyó los lineamientos y porta su EPP.</li>
                </ul>
              </div>
            </div>
          </section>

          {materiales.length > 0 && (
            <section className="mt-6 break-inside-avoid">
              <Rotulo>Materiales y herramienta</Rotulo>
              <table className="mt-2 w-full text-[12px]">
                <thead><tr className="border-b border-tinta text-left font-mono text-[10px] uppercase text-suave">
                  <th className={`py-1 font-normal ${conCodigo ? "w-24" : "w-10"}`}>{conCodigo ? "N° material" : "N°"}</th><th className="font-normal">Descripción</th><th className="w-14 text-right font-normal">Cant.</th>
                  <th className="w-20 pl-3 font-normal">Unidad</th><th className="w-14 text-center font-normal">Surtido</th></tr></thead>
                <tbody>
                  {materiales.map((m) => (
                    <tr key={m.n} className="border-b border-borde">
                      <td className={`py-1.5 font-mono ${conCodigo ? "" : "text-suave"}`}>{conCodigo ? (m.codigo ?? "—") : m.n}</td><td>{m.descripcion}</td>
                      <td className="text-right font-semibold tabular-nums">{m.cant}</td><td className="pl-3">{m.unidad}</td>
                      <td className="text-center"><span className="inline-block h-3.5 w-3.5 border border-tinta align-middle" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <section className="mt-6">
            <Rotulo>Rutina de mantenimiento</Rotulo>
            <p className="mt-1 text-[12px] text-suave">Cada sistema es un paso. Marca con una palomita ✓ cada actividad realizada. Si detectas desgaste, daño o fuga, anótalo en observaciones y notifica al supervisor en turno.</p>
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
              {c.tipos.map(([l, t]) => <li key={l} className="flex items-center gap-1.5"><span className="grid h-4 w-4 place-items-center border border-tinta font-mono text-[10px] font-semibold">{l}</span>{t}</li>)}
            </ul>
            <div className="mt-3 border-t border-tinta">
              {c.sistemas.map((s) => (
                <div key={s.n} className="grid grid-cols-[56px_minmax(0,1fr)] gap-x-3 border-b border-borde py-3">
                  <span className="font-mono text-[28px] font-extralight leading-none">{s.n}</span>
                  <div>
                    <h4 className="break-after-avoid text-[15px] font-semibold">{s.titulo}</h4>
                    <table className="mt-1 w-full text-[12px]">
                      <tbody>
                        {s.actividades.map((a) => (
                          <tr key={a.n} className="break-inside-avoid border-t border-borde">
                            <td className="w-11 py-1.5 align-top font-mono text-[11px] text-suave">{a.n}</td>
                            <td className="py-1.5 pr-2">{a.actividad}</td>
                            <td className="w-9 align-top"><span title={a.tipo ? nombreTipo.get(a.tipo) : undefined} className="mt-1 inline-grid h-4 w-4 place-items-center border border-tinta font-mono text-[10px] font-semibold">{a.tipo}</span></td>
                            <td className="w-9 align-top text-right"><span className="mt-0.5 inline-block h-4 w-4 border border-tinta" /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="mt-6 break-inside-avoid">
            <Rotulo>Observaciones</Rotulo>
            <p className="mt-1 text-[12px] text-suave">Fallas detectadas, refacciones requeridas, trabajos pendientes.</p>
            <div className="mt-2">{Array.from({ length: 5 }, (_, i) => <div key={i} className="h-7 border-b border-borde" />)}</div>
          </section>

          <section className="mt-6 break-inside-avoid">
            <Rotulo>Mano de obra aplicada</Rotulo>
            <p className="mt-1 text-[12px] text-suave">Máximo 4 personas.</p>
            <table className="mt-2 w-full border-collapse text-[11px]">
              <thead><tr className="border-b border-tinta text-left font-mono text-[10px] uppercase text-suave">
                <th className="w-7 py-1 font-normal">N°</th><th className="w-24 border-l border-borde pl-2 font-normal">N° empleado</th><th className="border-l border-borde pl-2 font-normal">Nombre del empleado</th>
                <th className="w-36 border-l border-borde pl-2 font-normal">Fecha y hora inicio</th><th className="w-36 border-l border-borde pl-2 font-normal">Fecha y hora fin</th><th className="w-16 border-l border-borde pl-2 font-normal">Total hrs</th></tr></thead>
              <tbody>
                {[1, 2, 3, 4].map((i) => (
                  <tr key={i} className="h-8 border-b border-borde"><td>{i}</td><td className="border-l border-borde" /><td className="border-l border-borde" />
                    <td className="border-l border-borde pl-2 font-mono text-suave">/ / :</td><td className="border-l border-borde pl-2 font-mono text-suave">/ / :</td><td className="border-l border-borde" /></tr>
                ))}
                <tr><td colSpan={5} className="py-1.5 pr-2 text-right font-mono text-[10px] uppercase text-suave">Total de horas realizadas</td><td className="h-8 border border-tinta" /></tr>
              </tbody>
            </table>
          </section>

          <section className="mt-6 break-inside-avoid">
            <Rotulo>Conformidad</Rotulo>
            <p className="mt-1 text-[12px] text-suave">Se firma de conformidad con el mantenimiento realizado.</p>
            <div className="mt-8 grid grid-cols-2 gap-10">
              {["Responsable de mantenimiento", "Responsable de área"].map((t) => (
                <div key={t} className="border-t border-tinta pt-1">
                  <p className="text-[12px] font-semibold uppercase">{t}</p>
                  <div className="h-12" />
                  <p className="border-t border-tinta pt-1 text-center font-mono text-[10px] uppercase text-suave">Nombre y firma</p>
                </div>
              ))}
            </div>
          </section>
        </td></tr></tbody>
      </table>
    </article>
  );
}
