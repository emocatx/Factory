import { EncabezadoAlmacen } from "@/components/almacen/EncabezadoAlmacen";
import { etiquetaRol, puedeGestionarUsuarios } from "@/lib/catalogos";
import { contextoAlmacen, type ParamsAlmacen } from "@/lib/almacenPagina";
import { diasDePrueba, modulosDe } from "@/lib/modulos";
import { existenciasDe } from "@/lib/refaccionesDatos";
import { cantidad } from "@/lib/refacciones";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Accesos del almacén" };

/** Accesos: quién eres, qué plantas ves y el estado del módulo; el administrador ve además a quién más se le dio acceso. */
export default async function Accesos({ searchParams }: { searchParams: Promise<ParamsAlmacen> }) {
  const { perfil, tenant, plantas, almacen, q } = await contextoAlmacen(searchParams);
  const [modulos, { existencias }] = await Promise.all([modulosDe(), existenciasDe(almacen)]);
  const dias = diasDePrueba(modulos.almacen);
  const usuarios = puedeGestionarUsuarios(perfil.rol)
    ? ((await (await createClient()).from("usuarios_perfiles").select("id, nombre, correo, rol, activo").in("rol", ["admin", "coordinador", "planeador", "supervisor", "almacenista"]).order("nombre")).data ?? [])
    : [];
  const dato = (t: string, v: React.ReactNode, pie?: string) => (
    <div className="caja-panel p-5"><p className="text-[13px] text-suave">{t}</p><p className="mt-1 break-words text-[20px] font-semibold leading-tight">{v}</p>{pie && <p className="mt-1 text-[13px] text-suave">{pie}</p>}</div>
  );
  return (
    <>
      <EncabezadoAlmacen titulo="Accesos" sub="Quién eres en el almacén y qué puedes ver." plantas={plantas} almacen={almacen} q={q} buscador={false} />
      <section aria-label="Tu acceso" className="entrar entrar-2 mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {dato("Usuario", perfil.correo)}
        {dato("Rol", etiquetaRol(perfil.rol))}
        {dato("Plantas con acceso", plantas.length === 1 ? plantas[0].nombre : `${plantas.length} plantas`, "Según tu alcance en la empresa")}
        {dato("Inventario visible", `${cantidad(existencias.length)} registros`, almacen ? plantas.find((p) => p.id === almacen)?.nombre : "Todas las plantas")}
      </section>
      <section aria-labelledby="mod" className="entrar entrar-3 caja-panel mb-4 p-5 lg:p-6">
        <h2 id="mod" className="text-[20px] font-semibold">Módulo de almacén</h2>
        <p className="mt-1 text-[15px] text-suave">
          {tenant.nombre_empresa}: {modulos.almacen.estado === "activo" ? "contratado y activo." : modulos.almacen.estado === "prueba" ? `en prueba${dias !== null ? `, quedan ${dias} ${dias === 1 ? "día" : "días"}` : ""}.` : "apagado."}
        </p>
      </section>
      {usuarios.length > 0 && (
        <section aria-labelledby="usr" className="entrar entrar-3 caja-panel p-5 lg:p-6">
          <h2 id="usr" className="text-[20px] font-semibold">Personas con acceso</h2>
          <ul className="mt-3 divide-y divide-borde">
            {usuarios.map((u) => (
              <li key={u.id as string} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0"><p className="truncate text-[15px] font-medium">{u.nombre as string}</p><p className="truncate text-[13px] text-suave">{u.correo as string}</p></div>
                <span className="chip bg-papel text-suave">{etiquetaRol(u.rol as never)}{u.activo ? "" : " · inactivo"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
