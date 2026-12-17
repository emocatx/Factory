/**
 * Ilustraciones de las tarjetas de «Módulos» en el celular: formas rellenas con degradado azul y piezas claras, con una
 * sombra suave en el piso (el mismo lenguaje de las ilustraciones de servicio de una app de viajes, dibujadas aquí).
 * Azul de base; verde (`ok`) donde algo está bien o listo y naranja (`alerta`) donde pide atención, como en el resto de la app. Todo sale de los tokens de color, así que en modo oscuro cambia solo. 64×64.
 */
const AZ = "var(--color-azul)";
const CLARO = "var(--color-sobre-azul)";
const SUAVE = `color-mix(in srgb, ${AZ} 30%, ${CLARO})`;
const MEDIO = `color-mix(in srgb, ${AZ} 62%, ${CLARO})`;
const HONDO = `color-mix(in srgb, ${AZ} 78%, var(--color-tinta))`;
const OK = "var(--color-ok)";
const AL = "var(--color-alerta)";
const GOK = "url(#im-ok)"; // verde: bien, listo, entra
const GAL = "url(#im-al)"; // naranja: atención
const G = "url(#im-g)";   // degradado azul (cuerpo)
const W = "url(#im-w)";   // pieza clara (papel, pantalla)
const borde = { stroke: `color-mix(in srgb, ${AZ} 32%, transparent)`, strokeWidth: 1.5 };
const trazo = { fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

const DIBUJOS: Record<string, React.ReactNode> = {
  ordenes: (<>
    <rect x="13" y="10" width="38" height="44" rx="7" fill={G} />
    <rect x="18" y="17" width="28" height="33" rx="4" fill={W} />
    <rect x="23" y="6" width="18" height="10" rx="4" fill={GAL} />
    <rect x="23" y="24" width="18" height="3.5" rx="1.75" fill={MEDIO} />
    <rect x="23" y="31" width="18" height="3.5" rx="1.75" fill={MEDIO} />
    <rect x="23" y="38" width="11" height="3.5" rx="1.75" fill={MEDIO} />
  </>),
  planes: (<>
    <rect x="9" y="14" width="46" height="40" rx="8" fill={W} {...borde} />
    <path d="M9 22a8 8 0 0 1 8-8h30a8 8 0 0 1 8 8v6H9z" fill={G} />
    <rect x="19" y="8" width="5" height="12" rx="2.5" fill={HONDO} />
    <rect x="40" y="8" width="5" height="12" rx="2.5" fill={HONDO} />
    <circle cx="32" cy="40" r="9" fill={GOK} /><path d="M27.5 40l3.5 3.5 6-7" stroke={CLARO} strokeWidth="3.5" {...trazo} />
  </>),
  equipos: (<>
    <rect x="42" y="8" width="5" height="42" rx="2.5" fill={HONDO} />
    <rect x="42" y="45" width="17" height="4.5" rx="2.25" fill={AZ} />
    <rect x="47" y="33" width="10" height="11" rx="2" fill={W} {...borde} />
    <rect x="7" y="29" width="30" height="17" rx="6" fill={G} />
    <path d="M13 29V19a4 4 0 0 1 4-4h9a3 3 0 0 1 3 3v11" stroke={HONDO} strokeWidth="3.5" {...trazo} />
    <rect x="17" y="19" width="9" height="9" rx="2" fill={W} />
    <circle cx="16" cy="48" r="6.5" fill={HONDO} /><circle cx="16" cy="48" r="2.5" fill={CLARO} />
    <circle cx="33" cy="48" r="6.5" fill={HONDO} /><circle cx="33" cy="48" r="2.5" fill={CLARO} />
  </>),
  analisis: (<>
    <rect x="8" y="52" width="48" height="3" rx="1.5" fill={SUAVE} />
    <rect x="11" y="20" width="12" height="32" rx="3.5" fill={G} />
    <rect x="26" y="30" width="12" height="22" rx="3.5" fill={G} />
    <rect x="41" y="39" width="12" height="13" rx="3.5" fill={G} />
    <path d="M13 13C27 13 39 17 55 31" stroke={AL} strokeWidth="3" {...trazo} />
    <circle cx="13" cy="13" r="4" fill={W} stroke={AL} strokeWidth="2.5" />
    <circle cx="55" cy="31" r="4" fill={W} stroke={AL} strokeWidth="2.5" />
  </>),
  indicadores: (<>
    <path d="M10 44a22 22 0 0 1 44 0" stroke={SUAVE} strokeWidth="8" {...trazo} />
    <path d="M10 44A22 22 0 0 1 46 27" stroke={OK} strokeWidth="8" {...trazo} />
    <path d="M32 44l10-14" stroke={HONDO} strokeWidth="4" {...trazo} />
    <circle cx="32" cy="44" r="6" fill={W} stroke={HONDO} strokeWidth="3" />
  </>),
  cerradas: (<>
    <rect x="13" y="8" width="38" height="46" rx="7" fill={W} {...borde} />
    <rect x="21" y="15" width="22" height="3.5" rx="1.75" fill={MEDIO} />
    <circle cx="32" cy="36" r="13" fill={GOK} />
    <path d="M25.5 36.5l5 5 9-10" stroke={CLARO} strokeWidth="4.5" {...trazo} />
  </>),
  historial: (<>
    <circle cx="32" cy="32" r="23" fill={G} />
    <circle cx="32" cy="32" r="17" fill={W} />
    <path d="M32 21v12l8 5" stroke={HONDO} strokeWidth="4" {...trazo} />
    <path d="M5 22l3 11 10-5z" fill={AZ} />
  </>),
  configuracion: (<>
    <g fill={AZ}>
      <rect x="28" y="6" width="8" height="12" rx="2.5" />
      <rect x="28" y="6" width="8" height="12" rx="2.5" transform="rotate(45 32 32)" />
      <rect x="28" y="6" width="8" height="12" rx="2.5" transform="rotate(90 32 32)" />
      <rect x="28" y="6" width="8" height="12" rx="2.5" transform="rotate(135 32 32)" />
      <rect x="28" y="6" width="8" height="12" rx="2.5" transform="rotate(180 32 32)" />
      <rect x="28" y="6" width="8" height="12" rx="2.5" transform="rotate(225 32 32)" />
      <rect x="28" y="6" width="8" height="12" rx="2.5" transform="rotate(270 32 32)" />
      <rect x="28" y="6" width="8" height="12" rx="2.5" transform="rotate(315 32 32)" />
    </g>
    <circle cx="32" cy="32" r="18" fill={G} />
    <circle cx="32" cy="32" r="8" fill={W} />
  </>),
  usuarios: (<>
    <circle cx="42" cy="21" r="7.5" fill={SUAVE} />
    <path d="M29 48c0-9 5-14 13-14s13 5 13 14z" fill={SUAVE} />
    <circle cx="24" cy="24" r="9" fill={G} />
    <path d="M7 53c0-11 7-17 17-17s17 6 17 17z" fill={G} />
  </>),
  dashboard: (<>
    <rect x="8" y="10" width="21" height="17" rx="5" fill={G} />
    <rect x="33" y="10" width="23" height="17" rx="5" fill={W} {...borde} />
    <rect x="8" y="31" width="25" height="23" rx="5" fill={W} {...borde} />
    <rect x="37" y="31" width="19" height="23" rx="5" fill={G} />
  </>),
  inventario: (<>
    <path d="M32 7l23 11-23 11L9 18z" fill={SUAVE} />
    <path d="M9 18l23 11v26L9 44z" fill={G} />
    <path d="M55 18L32 29v26l23-11z" fill={HONDO} />
    <path d="M20.5 12.5l23 11" stroke={CLARO} strokeWidth="3" {...trazo} />
  </>),
  transacciones: (<>
    <path d="M9 22h38M38 11l11 11-11 11" stroke={AZ} strokeWidth="5.5" {...trazo} />
    <path d="M55 43H17M26 32L15 43l11 11" stroke={OK} strokeWidth="5.5" {...trazo} />
  </>),
  alertas: (<>
    <path d="M32 9L55 49H9z" fill={GAL} stroke={AL} strokeWidth="7" strokeLinejoin="round" />
    <rect x="29.5" y="23" width="5" height="15" rx="2.5" fill={CLARO} />
    <circle cx="32" cy="44" r="3" fill={CLARO} />
  </>),
  accesos: (<>
    <path d="M32 7l21 8v15c0 13-9 21-21 26C20 51 11 43 11 30V15z" fill={GOK} />
    <path d="M22 31l8 8 13-15" stroke={CLARO} strokeWidth="4.5" {...trazo} />
  </>),
  etiquetas: (<>
    <rect x="8" y="8" width="21" height="21" rx="5" fill={G} /><rect x="14" y="14" width="9" height="9" rx="2" fill={W} />
    <rect x="35" y="8" width="21" height="21" rx="5" fill={G} /><rect x="41" y="14" width="9" height="9" rx="2" fill={W} />
    <rect x="8" y="35" width="21" height="21" rx="5" fill={G} /><rect x="14" y="41" width="9" height="9" rx="2" fill={W} />
    <rect x="35" y="35" width="9" height="9" rx="2.5" fill={MEDIO} /><rect x="47" y="47" width="9" height="9" rx="2.5" fill={MEDIO} />
  </>),
  registro: (<>
    <rect x="9" y="8" width="34" height="42" rx="6" fill={W} {...borde} />
    <rect x="16" y="16" width="20" height="3.5" rx="1.75" fill={MEDIO} />
    <rect x="16" y="23" width="14" height="3.5" rx="1.75" fill={MEDIO} />
    <circle cx="44" cy="44" r="13" fill={G} />
    <path d="M44 37v14M37 44h14" stroke={CLARO} strokeWidth="4.5" {...trazo} />
  </>),
};
DIBUJOS.resumen = DIBUJOS.dashboard;
DIBUJOS.seguimiento = DIBUJOS.planes;

export const hayIlustracion = (clave: string) => clave in DIBUJOS;

export function IlustracionModulo({ clave }: { clave: string }) {
  return (
    <svg viewBox="0 0 64 64" width="52" height="52" aria-hidden="true">
      <defs>
        <linearGradient id="im-g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: MEDIO }} /><stop offset="1" style={{ stopColor: AZ }} />
        </linearGradient>
        <linearGradient id="im-ok" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: `color-mix(in srgb, ${OK} 62%, ${CLARO})` }} /><stop offset="1" style={{ stopColor: OK }} />
        </linearGradient>
        <linearGradient id="im-al" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: `color-mix(in srgb, ${AL} 62%, ${CLARO})` }} /><stop offset="1" style={{ stopColor: AL }} />
        </linearGradient>
        <linearGradient id="im-w" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: CLARO }} /><stop offset="1" style={{ stopColor: SUAVE }} />
        </linearGradient>
      </defs>
      <ellipse cx="32" cy="59" rx="19" ry="3" style={{ fill: AZ, opacity: 0.14 }} />
      {DIBUJOS[clave] ?? DIBUJOS.ordenes}
    </svg>
  );
}
