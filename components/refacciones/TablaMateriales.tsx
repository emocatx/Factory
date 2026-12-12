"use client";

import { useEffect, useState, useTransition } from "react";
import { Aviso, Vacio } from "@/components/ui";
import { Dialogo } from "./Dialogo";
import { coincide, EVENTO_NUEVO_MATERIAL, useBusqueda } from "@/components/almacen/busqueda";
import { cambiarActivoMaterial, cambiarClaveMaterial, guardarMaterial } from "@/app/(app)/almacen/acciones";
import { Desplegable } from "@/components/Desplegable";
import { cantidad, dinero, LIMITES, RUBROS, type Material } from "@/lib/refacciones";
import { CATEGORIAS, CON_RENDER } from "@/lib/planAnual";

const VACIO: Material = { id_material: "", clave: "", descripcion: "", unidad: "PZA", costo_unitario: null, minimo: null, maximo: null, categoria: null, ubicacion: null, activo: true, rubro: null, para_equipos: null, tipo_equipo: null, componente: null };
const MAX_FILAS = 300;

/** Catálogo de materiales: lista, alta y edición (en una ventana) y baja/reactivación. `editable` = quien puede escribir. */
export function TablaMateriales({ todos, fabricantes, editable, esAdmin, q, abrirNuevo, editarId }: {
  todos: Material[]; editable: boolean;
  /** Solo el administrador cambia la clave (SKU) de un material que ya existe. */
  esAdmin?: boolean; q: string; abrirNuevo?: boolean;
  /** Fabricantes de los equipos: a cuál aplica una refacción. */
  fabricantes: string[];
  /** Llega del QR de la refacción (?editar=): la ventana de edición abre con ese material. */
  editarId?: string;
}) {
  const [editando, setEditando] = useState<Material | null>(
    !editable ? null : abrirNuevo ? VACIO : (editarId && todos.find((m) => m.id_material === editarId)) || null);
  const [error, setError] = useState<string>();
  const [aviso, setAviso] = useState<string>();
  const [pend, start] = useTransition();
  useEffect(() => {
    if (!editable) return;
    const abrir = () => { setAviso(undefined); setError(undefined); setEditando(VACIO); };
    window.addEventListener(EVENTO_NUEVO_MATERIAL, abrir);
    return () => window.removeEventListener(EVENTO_NUEVO_MATERIAL, abrir);
  }, [editable]);
  const busqueda = useBusqueda(q);
  const hayFiltro = !!busqueda;
  const materiales = todos.filter((m) => coincide(busqueda, m));
  const visibles = materiales.slice(0, MAX_FILAS);

  function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setError(undefined);
    start(async () => {
      // El administrador puede cambiar la clave: primero se renombra y luego se guardan los demás datos con la clave nueva.
      if (esAdmin && editando && editando.id_material && f.clave.trim() !== editando.clave) {
        const c = await cambiarClaveMaterial(editando.id_material, f.clave);
        if (!c.ok) { setError(c.mensaje); return; }
      }
      const r = await guardarMaterial(f);
      if (!r.ok) { setError(r.mensaje); return; }
      setAviso(r.mensaje);
      setEditando(null);
    });
  }

  /** Al escribir una clave que ya existe, se abre ese material con todos sus datos para cambiar solo lo necesario. */
  function buscarClave(valor: string) {
    const c = valor.trim().toLowerCase();
    if (!c) return;
    const m = todos.find((x) => x.clave.toLowerCase() === c);
    if (m) { setError(undefined); setEditando(m); }
  }

  function alternar(m: Material) {
    setAviso(undefined);
    start(async () => {
      const r = await cambiarActivoMaterial(m.id_material, !m.activo);
      setAviso(r.mensaje);
    });
  }

  const nuevo = !editando?.id_material;
  const num = (v: number | null) => (v === null ? "" : String(v));

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[15px] text-suave" aria-live="polite">
          <span className="text-[17px] font-semibold tabular-nums text-tinta">{materiales.length.toLocaleString("es-MX")}</span> {materiales.length === 1 ? "material" : "materiales"}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {aviso && <span role="status" className="chip bg-ok-suave text-ok-texto">{aviso}</span>}
          {editable && <button type="button" className="btn-sec min-h-10 px-4 text-[15px]" onClick={() => { setAviso(undefined); setError(undefined); setEditando(VACIO); }}>Nuevo material</button>}
        </div>
      </div>

      {materiales.length === 0 ? (
        <Vacio titulo={hayFiltro ? "Sin coincidencias" : "Aún no hay materiales"}>
          {hayFiltro ? "Prueba con otra clave o descripción." : "Da de alta el primero o cárgalos todos desde Excel con el recuadro de arriba."}
        </Vacio>
      ) : (
        <div className="caja-panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-[15px]">
              <caption className="sr-only">Catálogo de materiales</caption>
              <thead className="text-left text-[14px] text-suave">
                <tr>
                  <th scope="col" className="px-5 pb-2 pt-4 font-medium">Material</th>
                  <th scope="col" className="px-3 pb-2 pt-4 font-medium">Unidad</th>
                  <th scope="col" className="px-3 pb-2 pt-4 text-right font-medium">Costo</th>
                  <th scope="col" className="px-3 pb-2 pt-4 text-right font-medium">Mín.</th>
                  <th scope="col" className="px-3 pb-2 pt-4 text-right font-medium">Máx.</th>
                  <th scope="col" className="px-3 pb-2 pt-4 font-medium">Ubicación</th>
                  {editable && <th scope="col" className="px-5 pb-2 pt-4"><span className="sr-only">Acciones</span></th>}
                </tr>
              </thead>
              <tbody>
                {visibles.map((m) => (
                  <tr key={m.id_material} className={`odd:bg-papel/60 ${m.activo ? "" : "text-suave"} ${editable ? "cursor-pointer hover:bg-panel-2" : ""}`}
                    onClick={editable ? () => { setAviso(undefined); setError(undefined); setEditando(m); } : undefined}>
                    <td className="px-5 py-3">
                      <p className="font-medium">{m.descripcion}{!m.activo && <span className="chip ml-2 bg-panel-2 align-middle text-[12px] text-suave">De baja</span>}</p>
                      <p className="text-[13px] text-suave"><span className="font-mono">{m.clave}</span>{m.categoria && <span> · {m.categoria}</span>}</p>
                    </td>
                    <td className="px-3 py-3">{m.unidad}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{dinero(m.costo_unitario)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{cantidad(m.minimo)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{cantidad(m.maximo)}</td>
                    <td className="px-3 py-3">{m.ubicacion ?? <span className="text-suave">—</span>}</td>
                    {editable && (
                      <td className="whitespace-nowrap px-5 py-3 text-right">
                        <button type="button" className="enlace min-h-10 cursor-pointer px-2 font-semibold underline" onClick={(e) => { e.stopPropagation(); setAviso(undefined); setError(undefined); setEditando(m); }}>Editar</button>
                        <button type="button" disabled={pend} className="enlace min-h-10 cursor-pointer px-2 text-[14px] text-suave underline" onClick={(e) => { e.stopPropagation(); alternar(m); }}>{m.activo ? "Dar de baja" : "Reactivar"}</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {materiales.length > visibles.length && (
            <p className="bg-papel px-5 py-3 text-[13px] text-suave">Se muestran los primeros {visibles.length} de {materiales.length.toLocaleString("es-MX")}; usa la búsqueda para acotar.</p>
          )}
        </div>
      )}

      <Dialogo abierto={!!editando} alCerrar={() => setEditando(null)} titulo={nuevo ? "Nuevo material" : "Editar material"}>
        {editando && (
          <form key={editando.id_material || "nuevo"} onSubmit={guardar} className="space-y-4">
            <label className="block"><span className="etiqueta">Clave (número de material de SAP)</span>
              <input name="clave" required readOnly={!nuevo && !esAdmin} defaultValue={editando.clave} maxLength={LIMITES.clave} autoComplete="off" className="campo font-mono read-only:bg-panel-2"
                onBlur={nuevo ? (e) => buscarClave(e.target.value) : undefined}
                onKeyDown={nuevo ? (e) => { if (e.key === "Enter") { e.preventDefault(); buscarClave(e.currentTarget.value); } } : undefined} />
              {nuevo && <span className="mt-1 block text-[13px] text-suave">Si la clave ya existe, se abren sus datos para editarlos.</span>}
              {!nuevo && esAdmin && <span className="mt-1 block text-[13px] text-suave">Solo el administrador la cambia. El historial y las existencias se conservan.</span>}</label>
            <label className="block"><span className="etiqueta">Descripción</span>
              <input name="descripcion" required defaultValue={editando.descripcion} maxLength={LIMITES.descripcion} className="campo" /></label>
            <div>
              <label htmlFor="mat-rubro" className="etiqueta">Rubro</label>
              <Desplegable id="mat-rubro" name="rubro" defaultValue={editando.rubro ?? ""} placeholder="Sin clasificar"
                opciones={[{ valor: "", etiqueta: "Sin clasificar" }, ...RUBROS.map((r) => ({ valor: r.valor, etiqueta: r.etiqueta, detalle: r.detalle }))]} />
              <span className="mt-1 block text-[13px] text-suave">Una refacción de equipo pide el equipo al sacarla; lo demás se mide por rubro.</span>
            </div>
            <div>
              <label htmlFor="mat-fabricante" className="etiqueta">Para equipos de (opcional)</label>
              <Desplegable id="mat-fabricante" name="para_equipos" defaultValue={editando.para_equipos ?? ""} placeholder="Todos los equipos" buscar
                opciones={[{ valor: "", etiqueta: "Todos los equipos" }, ...fabricantes.map((f) => ({ valor: f, etiqueta: f }))]} />
              <span className="mt-1 block text-[13px] text-suave">Al sacarla solo se ofrecen los equipos de ese fabricante.</span>
            </div>
            <div>
              <label htmlFor="mat-tipo" className="etiqueta">Tipo de equipo (opcional)</label>
              <Desplegable id="mat-tipo" name="tipo_equipo" defaultValue={editando.tipo_equipo ?? ""} placeholder="Todos los tipos" buscar
                opciones={[{ valor: "", etiqueta: "Todos los tipos" }, ...[...CON_RENDER].map((k) => ({ valor: k, etiqueta: CATEGORIAS[k] }))]} />
              <span className="mt-1 block text-[13px] text-suave">Al sacarla solo se ofrecen los equipos de ese tipo (Andén, Montacargas…).</span>
            </div>
            <div>
              <label htmlFor="mat-componente" className="etiqueta">Componente (opcional)</label>
              <input id="mat-componente" name="componente" defaultValue={editando.componente ?? ""} maxLength={80} className="campo"
                placeholder="Rampa niveladora, gancho de retención…" />
              <span className="mt-1 block text-[13px] text-suave">Reparte el gasto de refacciones dentro del equipo.</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className="etiqueta">Unidad</span>
                <input name="unidad" defaultValue={editando.unidad} maxLength={LIMITES.unidad} className="campo" placeholder="PZA" /></label>
              <label className="block"><span className="etiqueta">Costo unitario (MXN)</span>
                <input name="costo_unitario" inputMode="decimal" defaultValue={num(editando.costo_unitario)} maxLength={14} className="campo tabular-nums" /></label>
              <label className="block"><span className="etiqueta">Mínimo</span>
                <input name="minimo" inputMode="decimal" defaultValue={num(editando.minimo)} maxLength={12} className="campo tabular-nums" /></label>
              <label className="block"><span className="etiqueta">Máximo</span>
                <input name="maximo" inputMode="decimal" defaultValue={num(editando.maximo)} maxLength={12} className="campo tabular-nums" /></label>
              <label className="block"><span className="etiqueta">Categoría</span>
                <input name="categoria" defaultValue={editando.categoria ?? ""} maxLength={LIMITES.texto} className="campo" /></label>
              <label className="block"><span className="etiqueta">Ubicación</span>
                <input name="ubicacion" defaultValue={editando.ubicacion ?? ""} maxLength={LIMITES.texto} className="campo" /></label>
            </div>
            {error && <Aviso tono="paro">{error}</Aviso>}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="btn-sec" onClick={() => setEditando(null)}>Cancelar</button>
              <button className="btn-primario" disabled={pend} aria-busy={pend}>{pend ? "Guardando…" : "Guardar"}</button>
            </div>
          </form>
        )}
      </Dialogo>
    </div>
  );
}
