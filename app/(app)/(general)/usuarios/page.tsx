import { createClient } from "@/lib/supabase/server";
import { exigirRol } from "@/lib/sesion";
import { Aviso, Encabezado } from "@/components/ui";
import { etiquetaRol, ROLES, ROLES_GESTORES, rolesQueOtorga } from "@/lib/catalogos";
import { actualizarUsuario } from "./actions";
import { FormAlta } from "./FormAlta";
import { EliminarUsuario } from "./EliminarUsuario";
import { PlantasPersona } from "./PlantasPersona";
import type { Perfil } from "@/lib/tipos";
import { BotonEnviar } from "@/components/BotonEnviar";
import { Desplegable } from "@/components/Desplegable";

export const metadata = { title: "Usuarios" };

export default async function Usuarios({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { perfil: yo, tenant } = await exigirRol(ROLES_GESTORES);
  const otorga = ROLES.filter((r) => rolesQueOtorga(yo.rol).includes(r.valor));
  const alcance = yo.rol === "admin" ? "Puedes dar de alta cualquier rol."
    : `Como ${etiquetaRol(yo.rol).toLowerCase()} puedes dar de alta: ${otorga.map((r) => r.etiqueta.toLowerCase()).join(", ")}.`;
  const editable = (u: Perfil) => u.id !== yo.id && (yo.rol === "admin" || rolesQueOtorga(yo.rol).includes(u.rol));
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data }, { data: asig }, { data: alm }, { data: emp }] = await Promise.all([
    supabase.from("usuarios_perfiles").select("id, tenant_id, nombre, correo, rol, activo, todos_almacenes").order("nombre"),
    supabase.from("usuarios_almacenes").select("usuario_id, almacen_id"),
    supabase.from("almacenes").select("id_almacen, nombre_almacen").eq("activo", true).order("nombre_almacen"),
    supabase.from("tenants").select("alcance_por_almacen").maybeSingle(),
  ]);
  const usuarios = (data ?? []) as (Perfil & { todos_almacenes: boolean })[];
  const plantas = (alm ?? []).map((a) => ({ id: a.id_almacen as string, nombre: a.nombre_almacen as string }));
  const nombrePlanta = new Map(plantas.map((p) => [p.id, p.nombre]));
  const asignadas = new Map<string, string[]>();
  for (const a of asig ?? []) asignadas.set(a.usuario_id as string, [...(asignadas.get(a.usuario_id as string) ?? []), a.almacen_id as string]);
  const alcanceActivo = !!emp?.alcance_por_almacen;
  /** Admin y gerente ven todas por su rol; los demás, las que se les asignan. */
  const plantasDe = (u: Perfil & { todos_almacenes: boolean }) => {
    if (u.rol === "admin" || u.rol === "gerente") return "Todas (por su rol)";
    if (u.todos_almacenes) return "Todas";
    const n = (asignadas.get(u.id) ?? []).map((id) => nombrePlanta.get(id)).filter(Boolean);
    return n.length ? n.join(", ") : "Sin planta";
  };
  const asignable = (u: Perfil) => yo.rol === "admin" && u.rol !== "admin" && u.rol !== "gerente";

  return (
    <>
      <Encabezado titulo="Usuarios" sub={`Personas de ${tenant.nombre_empresa}. El rol define qué pueden hacer; las plantas, qué ven.`} />
      {!alcanceActivo && <div className="mb-6"><Aviso tono="alerta">El filtro por planta está apagado: hoy todas las personas ven todas las plantas.</Aviso></div>}
      {sp.ok && <div className="mb-6"><Aviso tono="ok">{sp.ok}</Aviso></div>}
      {sp.error && <div className="mb-6" role="alert"><Aviso tono="paro">{sp.error}</Aviso></div>}

      <FormAlta roles={otorga} rolInicial={otorga.some((r) => r.valor === "tecnico") ? "tecnico" : otorga[0].valor} alcance={alcance} sitio={process.env.NEXT_PUBLIC_SITE_URL ?? ""} />

      <section className="caja-panel mb-6 p-6">
        <h2 className="text-xl font-semibold">Qué hace cada rol</h2>
        <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-5">
          {ROLES.map((r) => (
            <div key={r.valor}><dt className="font-semibold">{r.etiqueta}</dt><dd className="text-suave">{r.descripcion}</dd></div>
          ))}
        </dl>
      </section>

      <ul className="space-y-3">
        {usuarios.map((u) => (
          <li key={u.id} className={`caja-panel p-5 ${u.activo ? "" : "opacity-70"}`}>
            {editable(u) ? (
              <div>
              <form action={actualizarUsuario} className="grid items-center gap-4 lg:grid-cols-[minmax(0,1.2fr)_200px_auto]">
                <input type="hidden" name="id" value={u.id} />
                <div className="min-w-0">
                  <p className="truncate font-semibold">{u.nombre}</p>
                  <p className="truncate text-sm text-suave">{u.correo}</p>
                </div>
                <div><label htmlFor={`rol-${u.id}`} className="sr-only">Rol de {u.nombre}</label>
                  <Desplegable id={`rol-${u.id}`} name="rol" defaultValue={u.rol} compacto
                    opciones={otorga.map((r) => ({ valor: r.valor, etiqueta: r.etiqueta }))} /></div>
                <div className="flex items-center gap-4">
                  <label className="inline-flex min-h-11 items-center gap-2 text-[15px]">
                    <input type="checkbox" name="activo" defaultChecked={u.activo} className="h-5 w-5" /> Activo
                  </label>
                  <BotonEnviar className="btn-sec min-h-11">Guardar</BotonEnviar>
                </div>
              </form>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                {asignable(u)
                  ? <PlantasPersona id={u.id} nombre={u.nombre} plantas={plantas} asignadas={asignadas.get(u.id) ?? []} todas={u.todos_almacenes} />
                  : <p className="text-[14px] text-suave">Plantas: <span className="font-medium text-tinta">{plantasDe(u)}</span></p>}
              </div>
              {yo.rol === "admin" && <EliminarUsuario id={u.id} nombre={u.nombre} />}
              </div>
            ) : (
              <div className="grid items-center gap-4 lg:grid-cols-[minmax(0,1.2fr)_200px_auto]">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{u.nombre}{u.id === yo.id && <span className="ml-2 text-sm font-normal text-suave">(tú)</span>}</p>
                  <p className="truncate text-sm text-suave">{u.correo}</p>
                </div>
                <p className="text-[15px] font-medium">{etiquetaRol(u.rol)}</p>
                <p className="text-[13px] text-suave">{u.activo ? "Activo" : "Inactivo"} · Plantas: {plantasDe(u)}{u.id !== yo.id && " · solo lectura"}</p>
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
