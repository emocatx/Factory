/**
 * Ilustraciones de las tarjetas de «Módulos» en el celular: objetos con su propio color, volumen (degradado de luz a
 * sombra, brillo arriba, cara lateral más oscura) y sombra suave en el piso, al estilo de las ilustraciones de servicio
 * de una app de viajes, dibujadas aquí. Los colores salen de los tokens (paro, motivo, ok, azul, alerta) y mezclas de
 * ellos; las piezas blancas y oscuras son fijas (papel, llantas), así que se ven igual en claro y en oscuro. 64×64.
 */
const BLANCO = "rgb(255 255 255)";
const OSCURO = "rgb(38 41 54)";
const CARBON = "rgb(70 74 88)";
const BRILLO = "rgb(255 255 255 / 0.55)";
const SOMBRA = "rgb(20 22 34 / 0.22)";

const FAMILIAS = {
  rojo: "var(--color-paro)",
  amarillo: "var(--color-motivo)",
  verde: "var(--color-ok)",
  azul: "var(--color-azul)",
  naranja: "var(--color-alerta)",
  morado: "color-mix(in srgb, var(--color-azul) 52%, var(--color-paro))",
  cian: "color-mix(in srgb, var(--color-azul) 55%, var(--color-ok))",
  carton: "color-mix(in srgb, var(--color-alerta) 78%, rgb(120 80 50))",
  acero: "rgb(142 148 164)",
} as const;
type F = keyof typeof FAMILIAS;
const g = (f: F) => `url(#im-${f})`;
const papel = "url(#im-papel)";
const borde = { stroke: "rgb(20 22 34 / 0.14)", strokeWidth: 1.2 };
const trazo = { fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const linea = (x: number, y: number, w: number, c: string = "rgb(20 22 34 / 0.22)") => <rect x={x} y={y} width={w} height="3.4" rx="1.7" fill={c} />;

const DIBUJOS: Record<string, React.ReactNode> = {
  // Preventivos: calendario rojo y blanco
  planes: (<>
    <rect x="8" y="12" width="48" height="44" rx="10" fill={papel} {...borde} />
    <path d="M8 24a10 10 0 0 1 10-10h28a10 10 0 0 1 10 10v5H8z" fill={g("rojo")} />
    <rect x="12" y="15" width="40" height="3" rx="1.5" fill={BRILLO} />
    <rect x="19" y="7" width="5.5" height="12" rx="2.75" fill={OSCURO} /><rect x="39.5" y="7" width="5.5" height="12" rx="2.75" fill={OSCURO} />
    {[16, 28].map((x) => [37, 46].map((y) => <rect key={`${x}${y}`} x={x} y={y} width="8" height="6" rx="2" fill="rgb(20 22 34 / 0.12)" />))}
    <circle cx="46" cy="42" r="8" fill={g("rojo")} /><path d="M42 42l3 3 5-6" stroke={BLANCO} strokeWidth="3" {...trazo} />
  </>),
  // Órdenes: tablilla azul con hoja blanca
  ordenes: (<>
    <rect x="12" y="9" width="40" height="46" rx="9" fill={g("azul")} />
    <rect x="17" y="16" width="30" height="34" rx="5" fill={papel} {...borde} />
    <rect x="22" y="4" width="20" height="12" rx="5" fill={g("acero")} /><circle cx="32" cy="9" r="2.2" fill={OSCURO} />
    {linea(22, 24, 20)}{linea(22, 31, 20)}{linea(22, 38, 12)}
    <rect x="14" y="11" width="36" height="3" rx="1.5" fill={BRILLO} />
  </>),
  // Equipos: montacargas amarillo, de perfil
  equipos: (<>
    {/* mástil y horquillas */}
    <rect x="45" y="8" width="6" height="42" rx="2" fill={CARBON} /><rect x="49" y="10" width="3" height="38" rx="1.5" fill={g("acero")} />
    <rect x="46" y="34" width="4" height="15" rx="1" fill={OSCURO} />
    <path d="M48 46h13a1.6 1.6 0 0 1 0 3.2H48z" fill={g("acero")} />
    {/* carrocería */}
    <path d="M6 45c0-8 3-12 9-12h9l6 5h14v12H12c-4 0-6-2-6-5z" fill={g("amarillo")} />
    <path d="M6 45c0-3 .5-5.5 1.6-7.500C9 36 11 33 15 33h9" stroke={BRILLO} strokeWidth="1.6" {...trazo} />
    {/* techo de protección y asiento */}
    <path d="M15 33V16" stroke={OSCURO} strokeWidth="3" {...trazo} /><path d="M37 38V16" stroke={OSCURO} strokeWidth="3" {...trazo} />
    <rect x="11" y="12" width="30" height="4.5" rx="2.250" fill={g("amarillo")} />
    <rect x="18" y="25" width="10" height="9" rx="3" fill={OSCURO} />
    <path d="M32 26l5 5" stroke={CARBON} strokeWidth="2.5" {...trazo} />
    {/* llantas */}
    <circle cx="37" cy="51" r="8" fill={OSCURO} /><circle cx="37" cy="51" r="3.5" fill={g("acero")} />
    <circle cx="14" cy="53" r="6" fill={OSCURO} /><circle cx="14" cy="53" r="2.5" fill={g("acero")} />
  </>),
  // Análisis de falla: barras naranja y curva roja
  analisis: (<>
    <rect x="8" y="52" width="48" height="3" rx="1.5" fill="rgb(20 22 34 / 0.18)" />
    <rect x="11" y="18" width="12" height="34" rx="3.5" fill={g("naranja")} />
    <rect x="26" y="29" width="12" height="23" rx="3.5" fill={g("naranja")} />
    <rect x="41" y="39" width="12" height="13" rx="3.5" fill={g("naranja")} />
    <path d="M13 11C27 11 40 15 55 29" stroke={g("rojo")} strokeWidth="3.2" {...trazo} />
    <circle cx="13" cy="11" r="4" fill={papel} stroke="var(--color-paro)" strokeWidth="2.5" />
    <circle cx="55" cy="29" r="4" fill={papel} stroke="var(--color-paro)" strokeWidth="2.5" />
  </>),
  // Indicadores: tablero con zonas verde, amarilla y roja
  indicadores: (<>
    <path d="M10 46A22 22 0 0 1 21 27" stroke={FAMILIAS.verde} strokeWidth="9" fill="none" />
    <path d="M21 27A22 22 0 0 1 43 27" stroke={FAMILIAS.amarillo} strokeWidth="9" fill="none" />
    <path d="M43 27A22 22 0 0 1 54 46" stroke={FAMILIAS.rojo} strokeWidth="9" fill="none" />
    <path d="M32 46l5-16" stroke={OSCURO} strokeWidth="4" {...trazo} />
    <circle cx="32" cy="46" r="6" fill={papel} stroke={OSCURO} strokeWidth="3" />
  </>),
  // Cerradas: tablilla verde con palomita
  cerradas: (<>
    <rect x="12" y="9" width="40" height="46" rx="9" fill={g("verde")} />
    <rect x="17" y="16" width="30" height="34" rx="5" fill={papel} {...borde} />
    <rect x="22" y="4" width="20" height="12" rx="5" fill={g("acero")} /><circle cx="32" cy="9" r="2.2" fill={OSCURO} />
    <path d="M23.5 33l6 6 11-13" stroke="var(--color-ok)" strokeWidth="5" {...trazo} />
  </>),
  // Dashboard / Inicio: mosaico verde azulado
  dashboard: (<>
    <rect x="8" y="9" width="22" height="18" rx="5.5" fill={g("cian")} />
    <rect x="34" y="9" width="22" height="18" rx="5.5" fill={papel} {...borde} />
    <rect x="8" y="31" width="26" height="24" rx="5.5" fill={papel} {...borde} />
    <rect x="38" y="31" width="18" height="24" rx="5.5" fill={g("cian")} />
    <rect x="11" y="12" width="16" height="3" rx="1.5" fill={BRILLO} /><rect x="41" y="38" width="12" height="3" rx="1.5" fill={BRILLO} />
  </>),
  // Inventario: caja de cartón
  inventario: (<>
    <path d="M32 7l23 11-23 11L9 18z" fill={g("carton")} />
    <path d="M9 18l23 11v26L9 44z" fill={FAMILIAS.carton} />
    <path d="M55 18L32 29v26l23-11z" fill={FAMILIAS.carton} /><path d="M55 18L32 29v26l23-11z" fill={SOMBRA} />
    <path d="M20.5 12.500l23 11L55 18 32 7z" fill="rgb(255 255 255 / 0.18)" />
    <path d="M21 12.500l23 11v6L21 18.500z" fill={BRILLO} />
  </>),
  // Transacciones: dos flechas
  transacciones: (<>
    <rect x="6" y="11" width="52" height="19" rx="9.5" fill={g("azul")} />
    <path d="M14 20.500h30M37 14.500l7 6-7 6" stroke={BLANCO} strokeWidth="4" {...trazo} />
    <rect x="6" y="34" width="52" height="19" rx="9.5" fill={g("cian")} />
    <path d="M50 43.500H20M27 37.500l-7 6 7 6" stroke={BLANCO} strokeWidth="4" {...trazo} />
  </>),
  // Alertas: triángulo amarillo
  alertas: (<>
    <path d="M32 8L56 50H8z" fill={g("amarillo")} stroke="var(--color-motivo)" strokeWidth="6" strokeLinejoin="round" />
    <path d="M32 8L56 50H8z" fill="none" stroke="rgb(20 22 34 / 0.12)" strokeWidth="1.2" strokeLinejoin="round" />
    <rect x="29.5" y="23" width="5" height="15" rx="2.5" fill={OSCURO} /><circle cx="32" cy="44.5" r="3" fill={OSCURO} />
  </>),
  // Accesos: escudo azul
  accesos: (<>
    <path d="M32 6l22 8v16c0 13-9 21-22 27C19 51 10 43 10 30V14z" fill={g("morado")} />
    <path d="M32 6l22 8v16c0 13-9 21-22 27z" fill={SOMBRA} />
    <path d="M21 31l8 8 14-16" stroke={BLANCO} strokeWidth="5" {...trazo} />
  </>),
  // Historial: reloj morado
  historial: (<>
    <circle cx="32" cy="33" r="23" fill={g("morado")} />
    <circle cx="32" cy="33" r="17" fill={papel} {...borde} />
    <path d="M32 22v12l8 5" stroke={OSCURO} strokeWidth="4" {...trazo} />
    <path d="M5 21l3 12 11-6z" fill={g("morado")} />
  </>),
  // Configuración: engrane de acero
  configuracion: (<>
    <g fill={FAMILIAS.acero}>
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <rect key={a} x="27.5" y="5" width="9" height="13" rx="3" transform={`rotate(${a} 32 32)`} />)}
    </g>
    <circle cx="32" cy="32" r="19" fill={g("acero")} />
    <circle cx="32" cy="32" r="8.5" fill={papel} {...borde} />
  </>),
  // Usuarios: dos personas
  usuarios: (<>
    <circle cx="43" cy="21" r="7.5" fill={g("naranja")} />
    <path d="M29 49c0-9 5-14 14-14s14 5 14 14z" fill={g("naranja")} />
    <circle cx="24" cy="24" r="9" fill={g("azul")} />
    <path d="M6 54c0-11 7-18 18-18s18 7 18 18z" fill={g("azul")} />
  </>),
  // Etiquetas / QR
  etiquetas: (<>
    <rect x="8" y="8" width="21" height="21" rx="5" fill={OSCURO} /><rect x="14" y="14" width="9" height="9" rx="2" fill={papel} />
    <rect x="35" y="8" width="21" height="21" rx="5" fill={OSCURO} /><rect x="41" y="14" width="9" height="9" rx="2" fill={papel} />
    <rect x="8" y="35" width="21" height="21" rx="5" fill={OSCURO} /><rect x="14" y="41" width="9" height="9" rx="2" fill={papel} />
    <rect x="35" y="35" width="9" height="9" rx="2.5" fill={CARBON} /><rect x="47" y="47" width="9" height="9" rx="2.5" fill={CARBON} />
  </>),
  // Registrar falla: hoja con +
  registro: (<>
    <rect x="9" y="8" width="35" height="43" rx="7" fill={papel} {...borde} />
    {linea(16, 17, 21)}{linea(16, 24, 14)}
    <circle cx="44" cy="44" r="13" fill={g("rojo")} />
    <path d="M44 37v14M37 44h14" stroke={BLANCO} strokeWidth="4.5" {...trazo} />
  </>),
};
DIBUJOS.resumen = DIBUJOS.dashboard;
DIBUJOS.seguimiento = DIBUJOS.planes;

export const hayIlustracion = (clave: string) => clave in DIBUJOS;

export function IlustracionModulo({ clave }: { clave: string }) {
  return (
    <svg viewBox="0 0 64 64" width="56" height="56" aria-hidden="true">
      <defs>
        {(Object.keys(FAMILIAS) as F[]).map((f) => (
          <linearGradient key={f} id={`im-${f}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: `color-mix(in srgb, ${FAMILIAS[f]} 62%, rgb(255 255 255))` }} />
            <stop offset="0.55" style={{ stopColor: FAMILIAS[f] }} />
            <stop offset="1" style={{ stopColor: `color-mix(in srgb, ${FAMILIAS[f]} 82%, rgb(20 22 34))` }} />
          </linearGradient>
        ))}
        <linearGradient id="im-papel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: BLANCO }} /><stop offset="1" style={{ stopColor: "rgb(226 230 240)" }} />
        </linearGradient>
      </defs>
      <ellipse cx="32" cy="59.5" rx="20" ry="3" style={{ fill: SOMBRA }} />
      {DIBUJOS[clave] ?? DIBUJOS.ordenes}
    </svg>
  );
}
