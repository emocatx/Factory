import { createClient } from "@/lib/supabase/server";
import { exigirRol } from "@/lib/sesion";
import { esAdmin } from "@/lib/catalogos";
import { Aviso, Encabezado } from "@/components/ui";
import type { Almacen, AreaFalla, Modo, Origen } from "@/lib/tipos";
import { alternarActivo, crearAlmacen, crearArea, crearModo, crearOrigen, guardarMetas, importarAlmacenes } from "./acciones";
import { ImportarAlmacenes } from "@/components/importar/ImportarAlmacenes";
import { BotonEnviar } from "@/components/BotonEnviar";
import { diagnosticarLlave } from "@/lib/diagnostico";
import { FichaAlmacen, type Ficha } from "./FichaAlmacen";
import { BorrarPlanta } from "./BorrarPlanta";

export const metadata = { title: "Configuración" };

export default async function Configuracion({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; bienvenida?: string }> }) {
  const { perfil, tenant } = await exigirRol(["admin"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [a, o, m, ar] = await Promise.all([
    supabase.from("almacenes").select("id_almacen, nombre_almacen, activo, ficha").order("nombre_almacen"),
    supabase.from("origenes_falla").select("id_origen, nombre, orden, activo").order("orden").order("nombre"),
    supabase.from("modos_falla").select("id_modo, nombre, orden, activo").order("orden").order("nombre"),
    supabase.from("areas_falla").select("id_area, nombre, orden, activo").order("orden").order("nombre"),
  ]);
  const almacenes = (a.data ?? []) as (Almacen & { ficha: Ficha })[];
  const origenes = (o.data ?? []) as Origen[];
  const modos = (m.data ?? []) as Modo[];
  const areas = (ar.data ?? []) as AreaFalla[];
  const diag = esAdmin(perfil.rol) ? await diagnosticarLlave() : null;

  return (
    <>
      <Encabezado titulo="Configuración" sub="Catálogos compartidos por todas las plantas de tu organización." />
      {sp.bienvenida && (
        <div className="mb-6"><Aviso tono="alerta">Organización creada. Primeros pasos: plantas, revisa los orígenes de falla y después carga los equipos de cada planta.</Aviso></div>
      )}
      {sp.ok && <div className="mb-6"><Aviso tono="ok">{sp.ok}</Aviso></div>}
      {sp.error && <div className="mb-6"><Aviso tono="paro">{sp.error}</Aviso></div>}

      {diag && (
        <section id="conexion" className="caja-panel mb-6 scroll-mt-24 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">Conexión para administrar usuarios</h2>
            <span className={`chip ${diag.ok ? "bg-ok-suave text-ok-texto" : "bg-paro-suave text-paro-texto"}`}>{diag.ok ? "Lista" : "Revisar"}</span>
          </div>
          <p className="mt-1 text-[15px] text-suave">Revisa la llave SUPABASE_SERVICE_ROLE_KEY de Vercel sin mostrarla.</p>
          <ul className="mt-4 space-y-1.5 text-[15px]">
            {diag.lineas.map((l, i) => (
              <li key={i} className="flex gap-2"><span aria-hidden="true" className={l.estado === "ok" ? "text-ok-texto" : l.estado === "mal" ? "text-paro-texto" : "text-alerta-texto"}>{l.estado === "ok" ? "✓" : l.estado === "mal" ? "✕" : "!"}</span><span>{l.texto}</span></li>
            ))}
          </ul>
        </section>
      )}

      <ImportarAlmacenes importar={importarAlmacenes} />
      <div className="grid gap-6">
        <Lista id="almacenes" titulo="Plantas" sub="CEDIS y sitios donde están los equipos. La ficha de la nave (andenes y pasillos) arma la planta en 3D." tabla="almacenes"
          items={almacenes.map((x) => ({
            id: x.id_almacen, nombre: x.nombre_almacen, activo: x.activo,
            detalle: (
              <>
                <FichaAlmacen id={x.id_almacen} nombre={x.nombre_almacen} ficha={x.ficha} editable={esAdmin(perfil.rol)} />
                {esAdmin(perfil.rol) && <BorrarPlanta id={x.id_almacen} nombre={x.nombre_almacen} />}
              </>
            ),
          }))}
          accion={crearAlmacen} placeholder="Ej. CDN1, Tijuana" />
      </div>

      <div className="mt-6 grid gap-6">
        <CatalogoFalla id="modos" titulo="Qué falla: componentes y modos" tabla="modos" accion={crearModo}
          sub="Se pide al cerrar cada orden. Responde qué parte del equipo falló (ruedas, hidráulico, banda…)."
          placeholder="Ej. Horquillas, Variador de frecuencia"
          items={modos.map((x) => ({ id: x.id_modo, nombre: x.nombre, activo: x.activo }))} />
        <CatalogoFalla id="origenes" titulo="Por qué falla: causas" tabla="origenes" accion={crearOrigen}
          sub="Se pide al cerrar cada orden. Responde por qué falló, para decidir la acción (capacitación, preventivo, rediseño)."
          placeholder="Ej. Sobrecarga, Contaminación"
          items={origenes.map((x) => ({ id: x.id_origen, nombre: x.nombre, activo: x.activo }))} />
        <CatalogoFalla id="areas" titulo="Áreas sin equipo" tabla="areas" accion={crearArea}
          sub="Lugares de la planta donde puede haber una falla que no es de un equipo: oficinas, comedor, despacho, mesa de control. Se eligen al registrar una solicitud."
          placeholder="Ej. Sala de juntas, Almacén de papelería"
          items={areas.map((x) => ({ id: x.id_area, nombre: x.nombre, activo: x.activo }))} />
      </div>

      {esAdmin(perfil.rol) && (
        <section id="metas" className="caja-panel mt-6 scroll-mt-24 p-6">
          <h2 className="text-xl font-semibold">Metas</h2>
          <p className="mt-1 text-[15px] text-suave">Las metas definen las insignias de Indicadores (Dentro de meta / Crítico).</p>
          <form action={guardarMetas} className="mt-5 grid gap-5 md:grid-cols-3">
            <label><span className="etiqueta">Meta de MTTR (horas, máximo)</span>
              <input name="meta_mttr_horas" type="number" step="0.1" min="0.1" required defaultValue={tenant.meta_mttr_horas} className="campo" /></label>
            <label><span className="etiqueta">Meta de disponibilidad (%, mínimo)</span>
              <input name="meta_disponibilidad_pct" type="number" step="0.1" min="1" max="100" required defaultValue={tenant.meta_disponibilidad_pct} className="campo" /></label>
            <label><span className="etiqueta">Meta de MTBF (horas, mínimo, opcional)</span>
              <input name="meta_mtbf_horas" type="number" step="0.1" min="0" defaultValue={tenant.meta_mtbf_horas ?? ""} className="campo" /></label>
            <div className="md:col-span-3"><BotonEnviar>Guardar metas</BotonEnviar></div>
          </form>
        </section>
      )}
    </>
  );
}

function Alternar({ tabla, id, activo }: { tabla: string; id: string; activo: boolean }) {
  return (
    <form action={alternarActivo}>
      <input type="hidden" name="tabla" value={tabla} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="activo" value={activo ? "1" : "0"} />
      <BotonEnviar className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full px-3 text-sm font-semibold underline-offset-2 hover:underline disabled:opacity-60" pendiente="…">{activo ? "Desactivar" : "Activar"}</BotonEnviar>
    </form>
  );
}

function Lista({ id, titulo, sub, tabla, items, accion, placeholder }: {
  id: string; titulo: string; sub: string; tabla: string;
  items: { id: string; nombre: string; activo: boolean; detalle?: React.ReactNode }[]; accion: (f: FormData) => Promise<void>; placeholder: string;
}) {
  return (
    <section id={id} className="caja-panel scroll-mt-24 p-6">
      <h2 className="text-xl font-semibold">{titulo}</h2>
      <p className="mt-1 text-[15px] text-suave">{sub}</p>
      <form action={accion} className="mt-5 flex gap-2">
        <label className="sr-only" htmlFor={`nuevo-${id}`}>Nuevo</label>
        <input id={`nuevo-${id}`} name="nombre" required className="campo min-h-11" placeholder={placeholder} />
        <BotonEnviar className="btn-sec min-h-11 shrink-0" pendiente="Agregando…">Agregar</BotonEnviar>
      </form>
      <ul className={`mt-5 space-y-1.5 overflow-y-auto ${items.some((i) => i.detalle) ? "max-h-[32rem]" : "max-h-80"}`}>
        {items.length === 0 && <li className="py-4 text-center text-[15px] text-suave">Sin registros todavía.</li>}
        {items.map((i) => (
          <li key={i.id} className="rounded-xl bg-papel px-4 py-2">
            <div className="flex items-center justify-between gap-3">
              <span className={i.activo ? "font-medium" : "text-suave line-through"}>{i.nombre}</span>
              <Alternar tabla={tabla} id={i.id} activo={i.activo} />
            </div>
            {i.detalle}
          </li>
        ))}
      </ul>
    </section>
  );
}

function CatalogoFalla({ id, titulo, sub, tabla, items, accion, placeholder }: {
  id: string; titulo: string; sub: string; tabla: string; placeholder: string;
  items: { id: string; nombre: string; activo: boolean }[]; accion: (f: FormData) => Promise<void>;
}) {
  return (
    <section id={id} className="caja-panel scroll-mt-24 p-6">
      <h2 className="text-xl font-semibold">{titulo}</h2>
      <p className="mt-1 max-w-2xl text-[15px] text-suave">{sub}</p>
      <form action={accion} className="mt-5 flex flex-wrap items-end gap-3">
        <label className="min-w-[220px] flex-1"><span className="etiqueta">Agregar</span>
          <input name="nombre" required className="campo min-h-11" placeholder={placeholder} /></label>
        <BotonEnviar className="btn-sec min-h-11" pendiente="Agregando…">Agregar</BotonEnviar>
      </form>
      <ul className="mt-6 grid gap-2 md:grid-cols-2">
        {items.map((x) => (
          <li key={x.id} className="flex items-center justify-between gap-3 rounded-xl bg-papel px-4 py-3">
            <div className="min-w-0">
              <p className={x.activo ? "font-medium" : "text-suave line-through"}>{x.nombre}</p>
            </div>
            <Alternar tabla={tabla} id={x.id} activo={x.activo} />
          </li>
        ))}
      </ul>
    </section>
  );
}
