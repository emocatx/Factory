"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Aviso } from "@/components/ui";
import { cambiarEstatusPrograma, terminarServicio } from "@/app/(app)/(general)/planes/accionesPrograma";

export type ServicioQr = {
  id: string;
  plan: string;
  fecha: string;
  estatus: "programado" | "asignado" | "en_ejecucion" | "reprogramado";
  vencido: boolean;
  responsable: string | null;
  iniciado_en: string | null;
};

const MIN = 2;
const MAX = 4;

/**
 * Lo que toca hacer en este equipo según el programa: Iniciar y, ya en ejecución, Terminar con las personas que
 * hicieron el mantenimiento (de 2 a 4). Cualquiera de ellas puede cerrar y anotar a las demás.
 */
export function ServicioEnCampo({ servicio, toca, puedeIniciar, personas, yo, zona }: {
  servicio: ServicioQr;
  /** "hoy", "vencido" o "proximo": cómo se presenta. */
  toca: "hoy" | "vencido" | "proximo";
  puedeIniciar: boolean;
  personas: { id: string; nombre: string }[];
  yo: string;
  zona: string;
}) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const [elegidas, setElegidas] = useState<Set<string>>(new Set([yo]));
  const [nota, setNota] = useState("");
  const [res, setRes] = useState<{ ok: boolean; mensaje: string } | null>(null);

  const fecha = (v: string) => new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${v}T00:00:00Z`));
  const desde = servicio.iniciado_en
    ? new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short", timeZone: zona }).format(new Date(servicio.iniciado_en))
    : null;
  const enEjecucion = servicio.estatus === "en_ejecucion";
  const titulo = toca === "hoy" ? `Hoy toca: ${servicio.plan}`
    : toca === "vencido" ? `Pendiente desde el ${fecha(servicio.fecha)}: ${servicio.plan}`
    : `Próximo: ${servicio.plan} · ${fecha(servicio.fecha)}`;

  function alternar(id: string) {
    setRes(null);
    setElegidas((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else if (n.size < MAX) n.add(id); return n; });
  }
  function empezar() {
    setRes(null);
    iniciar(async () => {
      const r = await cambiarEstatusPrograma([servicio.id], "en_ejecucion");
      setRes(r);
      if (r.ok) router.refresh();
    });
  }
  function terminar() {
    setRes(null);
    iniciar(async () => {
      const r = await terminarServicio(servicio.id, [...elegidas], nota);
      setRes(r);
      if (r.ok) router.refresh();
    });
  }

  return (
    <section className="caja-panel entrar mb-5 p-5" aria-label="Mantenimiento programado">
      <h2 className="text-[20px] font-semibold">{titulo}</h2>
      <p className="mt-1 text-[15px] text-suave">
        {enEjecucion ? `En ejecución${desde ? ` desde el ${desde}` : ""}.` : servicio.responsable ? `Asignado a ${servicio.responsable}.` : "Sin asignar."}
      </p>

      {res && <div className="mt-4"><Aviso tono={res.ok ? "ok" : "paro"}>{res.mensaje}</Aviso></div>}

      {!enEjecucion && puedeIniciar && (
        <button type="button" onClick={empezar} disabled={pendiente} className="btn-primario mt-4 min-h-12 w-full sm:w-auto sm:min-w-56">
          {pendiente ? "Iniciando…" : "Iniciar mantenimiento"}
        </button>
      )}
      {!enEjecucion && !puedeIniciar && (
        <p className="mt-4 text-[14px] text-suave">Solo lo inicia la persona asignada o un supervisor.</p>
      )}

      {enEjecucion && (
        <div className="mt-4">
          <fieldset>
            <legend className="text-[15px] font-medium">¿Quiénes lo hicieron? <span className="font-normal text-suave">De {MIN} a {MAX} personas</span></legend>
            <ul className="mt-2 grid gap-1 sm:grid-cols-2">
              {personas.map((p) => {
                const marcada = elegidas.has(p.id);
                const lleno = !marcada && elegidas.size >= MAX;
                return (
                  <li key={p.id}>
                    <label className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-[12px] px-3 text-[15px] ${marcada ? "bg-info-suave" : "hover:bg-papel"} ${lleno ? "opacity-50" : ""}`}>
                      <input type="checkbox" checked={marcada} disabled={lleno} onChange={() => alternar(p.id)} className="h-5 w-5" />
                      <span className="min-w-0 truncate">{p.nombre}{p.id === yo ? " (yo)" : ""}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
          <label className="mt-4 block text-[14px] text-suave">
            Nota (opcional)
            <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2} maxLength={300} className="campo mt-1" />
          </label>
          <button type="button" onClick={terminar} disabled={pendiente || elegidas.size < MIN}
            className="btn-primario mt-4 min-h-12 w-full sm:w-auto sm:min-w-56">
            {pendiente ? "Guardando…" : "Terminar mantenimiento"}
          </button>
          {elegidas.size < MIN && <p className="mt-2 text-[14px] text-suave">Marca al menos a {MIN} personas para terminar.</p>}
        </div>
      )}
    </section>
  );
}
