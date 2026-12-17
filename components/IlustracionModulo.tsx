/**
 * Ilustraciones de las tarjetas de «Módulos» en el celular. Estilo único: formas gruesas y redondeadas, color liso en
 * dos tonos (cara y base más oscura, como un volumen "extruido"), un brillo corto y un detalle propio por objeto.
 * Los colores salen de los tokens (paro, motivo, ok, azul, alerta) y mezclas de ellos; blancos y oscuros son fijos
 * (papel, llantas), así que se ven igual en claro y en oscuro. 64×64.
 */
const BLANCO = "rgb(255 255 255)";
const PAPEL_SOMBRA = "rgb(214 219 232)";
const OSCURO = "rgb(38 41 54)";
const CARBON = "rgb(78 83 99)";
const ACERO = "rgb(168 174 190)";
const BRILLO = "rgb(255 255 255 / 0.6)";
const PISO = "rgb(20 22 34 / 0.16)";
const TENUE = "rgb(20 22 34 / 0.2)";

const BASE = {
  rojo: "var(--color-paro)",
  amarillo: "var(--color-motivo)",
  verde: "var(--color-ok)",
  azul: "var(--color-azul)",
  naranja: "var(--color-alerta)",
  morado: "color-mix(in srgb, var(--color-azul) 52%, var(--color-paro))",
  cian: "color-mix(in srgb, var(--color-azul) 55%, var(--color-ok))",
  carton: "color-mix(in srgb, var(--color-alerta) 78%, rgb(120 80 50))",
  gris: "rgb(142 148 164)",
} as const;
type F = keyof typeof BASE;
const B = (f: F) => BASE[f];
const D = (f: F) => `color-mix(in srgb, ${BASE[f]} 76%, rgb(20 22 34))`;
const L = (f: F) => `color-mix(in srgb, ${BASE[f]} 55%, rgb(255 255 255))`;

const trazo = { fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const linea = (x: number, y: number, w: number, c: string = TENUE) => <rect x={x} y={y} width={w} height="3.4" rx="1.7" fill={c} />;
const brillo = (x: number, y: number, w: number) => <rect x={x} y={y} width={w} height="2.6" rx="1.3" fill={BRILLO} />;
/** Volumen: la misma forma más oscura, 3 puntos abajo, y encima la cara. */
const ext = (f: F, forma: React.ReactNode, dy = 3) => (
  <>
    <g transform={`translate(0 ${dy})`} fill={D(f)}>{forma}</g>
    <g fill={B(f)}>{forma}</g>
  </>
);
const papel = (x: number, y: number, w: number, h: number, r: number) => (
  <>
    <rect x={x} y={y + 3} width={w} height={h} rx={r} fill={PAPEL_SOMBRA} stroke="rgb(20 22 34 / 0.2)" strokeWidth="1.5" />
    <rect x={x} y={y} width={w} height={h} rx={r} fill={BLANCO} stroke="rgb(20 22 34 / 0.2)" strokeWidth="1.5" />
  </>
);

const DIBUJOS: Record<string, React.ReactNode> = {
  // Preventivos: calendario rojo y blanco
  planes: (<>
    {papel(8, 12, 48, 44, 10)}
    <path d="M8 22a10 10 0 0 1 10-10h28a10 10 0 0 1 10 10v7H8z" fill={D("rojo")} />
    <path d="M8 22a10 10 0 0 1 10-10h28a10 10 0 0 1 10 10v4H8z" fill={B("rojo")} />
    <rect x="19" y="6" width="6" height="13" rx="3" fill={OSCURO} /><rect x="39" y="6" width="6" height="13" rx="3" fill={OSCURO} />
    {[14, 26].map((x) => <rect key={x} x={x} y="36" width="9" height="7" rx="2.5" fill={PAPEL_SOMBRA} />)}
    <rect x="14" y="46" width="9" height="5" rx="2.5" fill={PAPEL_SOMBRA} /><rect x="26" y="46" width="9" height="5" rx="2.5" fill={PAPEL_SOMBRA} />
    <circle cx="46" cy="44" r="9" fill={D("rojo")} /><circle cx="46" cy="42.5" r="9" fill={B("rojo")} />
    <path d="M42 42.5l3 3 5.5-6.5" stroke={BLANCO} strokeWidth="3.2" {...trazo} />
  </>),
  // Órdenes: tablilla azul con hoja
  ordenes: (<>
    {ext("azul", <rect x="12" y="9" width="40" height="46" rx="9" />)}
    {papel(17, 16, 30, 34, 5)}
    <rect x="22" y="4" width="20" height="12" rx="5" fill={CARBON} /><rect x="27" y="7" width="10" height="3.5" rx="1.75" fill={ACERO} />
    {linea(22, 24, 20)}{linea(22, 31, 20)}{linea(22, 38, 12)}
  </>),
  // Cerradas: tablilla verde con palomita
  cerradas: (<>
    {ext("verde", <rect x="12" y="9" width="40" height="46" rx="9" />)}
    {papel(17, 16, 30, 34, 5)}
    <rect x="22" y="4" width="20" height="12" rx="5" fill={CARBON} /><rect x="27" y="7" width="10" height="3.5" rx="1.75" fill={ACERO} />
    <path d="M23.5 33.500l6 6 11-13" stroke={D("verde")} strokeWidth="5.5" {...trazo} />
  </>),
  // Equipos: montacargas amarillo de perfil
  equipos: (<>
    <rect x="46" y="6" width="5" height="44" rx="2.5" fill={CARBON} /><rect x="50" y="8" width="3" height="40" rx="1.5" fill={ACERO} />
    <rect x="44" y="33" width="4" height="15" rx="1.5" fill={OSCURO} />
    <path d="M47 46h14a2 2 0 0 1 0 4H47z" fill={ACERO} />
    <path d="M6 50V40q0-7 7-7h12l6 5h14v12z" fill={D("amarillo")} stroke={D("amarillo")} strokeWidth="3" strokeLinejoin="round" />
    <path d="M6 47V40q0-7 7-7h12l6 5h14v9z" fill={B("amarillo")} stroke={B("amarillo")} strokeWidth="3" strokeLinejoin="round" />
    <path d="M10 36q1-3 4-3" stroke={BRILLO} strokeWidth="2" {...trazo} />
    <path d="M13 33V15M38 38V15" stroke={CARBON} strokeWidth="3" {...trazo} />
    <rect x="9" y="10" width="33" height="6" rx="3" fill={D("amarillo")} /><rect x="9" y="10" width="33" height="4" rx="2" fill={B("amarillo")} />
    <rect x="17" y="21" width="10" height="13" rx="3.5" fill={OSCURO} />
    <path d="M31 27l5 6" stroke={CARBON} strokeWidth="3" {...trazo} />
    <circle cx="37" cy="52" r="8" fill={OSCURO} stroke={CARBON} strokeWidth="1.5" /><circle cx="37" cy="52" r="3.5" fill={ACERO} />
    <circle cx="14" cy="54" r="6" fill={OSCURO} stroke={CARBON} strokeWidth="1.5" /><circle cx="14" cy="54" r="2.5" fill={ACERO} />
  </>),
  // Análisis de falla: barras naranja y curva roja
  analisis: (<>
    <rect x="8" y="52" width="48" height="3.5" rx="1.75" fill={TENUE} />
    {[[11, 20, 32], [26, 30, 22], [41, 40, 12]].map(([x, y, h]) => (
      <g key={x}><rect x={x} y={y} width="12" height={h} rx="3.5" fill={D("naranja")} /><rect x={x} y={y} width="8.5" height={h} rx="3.5" fill={B("naranja")} /></g>
    ))}
    <path d="M13 12C27 12 40 16 55 30" stroke={B("rojo")} strokeWidth="3.5" {...trazo} />
    <circle cx="13" cy="12" r="4.5" fill={BLANCO} stroke={B("rojo")} strokeWidth="3" />
    <circle cx="55" cy="30" r="4.5" fill={BLANCO} stroke={B("rojo")} strokeWidth="3" />
  </>),
  // Indicadores: carátula con zonas verde, amarilla y roja
  indicadores: (<>
    <path d="M10 46A22 22 0 0 1 21 27" stroke={B("verde")} strokeWidth="10" fill="none" />
    <path d="M21 27A22 22 0 0 1 43 27" stroke={B("amarillo")} strokeWidth="10" fill="none" />
    <path d="M43 27A22 22 0 0 1 54 46" stroke={B("rojo")} strokeWidth="10" fill="none" />
    <path d="M32 46l6-17" stroke="var(--color-tinta)" strokeWidth="4.5" {...trazo} />
    <circle cx="32" cy="46" r="6.5" fill={BLANCO} stroke="var(--color-tinta)" strokeWidth="3.5" />
    <rect x="9" y="52" width="46" height="4" rx="2" fill={TENUE} />
  </>),
  // Dashboard / Inicio: mosaico
  dashboard: (<>
    {ext("cian", <rect x="8" y="8" width="23" height="19" rx="6" />, 2.5)}
    {ext("cian", <rect x="38" y="34" width="18" height="19" rx="6" />, 2.5)}
    {papel(34, 8, 22, 19, 6)}
    {papel(8, 34, 26, 19, 6)}
    {brillo(12, 12, 10)}
  </>),
  // Inventario: caja de cartón con cinta
  inventario: (<>
    <path d="M32 7l23 11-23 11L9 18z" fill={L("carton")} />
    <path d="M9 18l23 11v26L9 44z" fill={B("carton")} />
    <path d="M55 18L32 29v26l23-11z" fill={D("carton")} />
    <path d="M20.5 12.500l23 11-5.5 2.6-23-11z" fill={BLANCO} fillOpacity="0.7" />
    <rect x="13" y="38" width="9" height="6" rx="1.5" fill={BLANCO} transform="skewY(26) translate(0 -16)" fillOpacity="0.85" />
  </>),
  // Transacciones: dos flechas
  transacciones: (<>
    {ext("azul", <rect x="6" y="9" width="52" height="19" rx="9.5" />, 2.5)}
    <path d="M14 18.500h30M37 12.500l7 6-7 6" stroke={BLANCO} strokeWidth="4" {...trazo} />
    {ext("cian", <rect x="6" y="35" width="52" height="19" rx="9.5" />, 2.5)}
    <path d="M50 44.500H20M27 38.500l-7 6 7 6" stroke={BLANCO} strokeWidth="4" {...trazo} />
  </>),
  // Alertas: triángulo amarillo
  alertas: (<>
    <path d="M32 11L55 50H9z" fill={D("amarillo")} stroke={D("amarillo")} strokeWidth="8" strokeLinejoin="round" transform="translate(0 3)" />
    <path d="M32 11L55 50H9z" fill={B("amarillo")} stroke={B("amarillo")} strokeWidth="8" strokeLinejoin="round" />
    <rect x="29.5" y="24" width="5" height="14" rx="2.5" fill={OSCURO} /><circle cx="32" cy="44" r="3" fill={OSCURO} />
  </>),
  // Accesos: escudo morado
  accesos: (<>
    <path d="M32 6l22 8v16c0 13-9 21-22 27C19 51 10 43 10 30V14z" fill={B("morado")} />
    <path d="M32 6l22 8v16c0 13-9 21-22 27z" fill={D("morado")} />
    <path d="M21 31l8 8 14-16" stroke={BLANCO} strokeWidth="5.5" {...trazo} />
  </>),
  // Historial: reloj morado
  historial: (<>
    <rect x="28" y="4" width="8" height="6" rx="3" fill={D("morado")} />
    {ext("morado", <circle cx="32" cy="32" r="23" />)}
    <circle cx="32" cy="32" r="17" fill={BLANCO} />
    <path d="M32 21v12l8 5" stroke={OSCURO} strokeWidth="4.5" {...trazo} />
    <circle cx="32" cy="32" r="2.5" fill={OSCURO} />
  </>),
  // Configuración: engrane gris
  configuracion: (<>
    {ext("gris", <g>
      {[0, 45, 90, 135].map((a) => <rect key={a} x="27" y="5" width="10" height="54" rx="3.5" transform={`rotate(${a} 32 32)`} />)}
      <circle cx="32" cy="32" r="19" />
    </g>, 2.5)}
    <circle cx="32" cy="32" r="8.5" fill={BLANCO} /><circle cx="32" cy="32" r="8.5" fill="none" stroke={PAPEL_SOMBRA} strokeWidth="2" />
    {brillo(22, 21, 9)}
  </>),
  // Usuarios: dos personas
  usuarios: (<>
    {ext("naranja", <g><circle cx="43" cy="21" r="7.5" /><path d="M29 48c0-9 5-14 14-14s14 5 14 14z" /></g>, 2.5)}
    {ext("azul", <g><circle cx="24" cy="24" r="9" /><path d="M6 53c0-11 7-18 18-18s18 7 18 18z" /></g>, 2.5)}
  </>),
  // Etiquetas / QR
  etiquetas: (<>
    {[[8, 8], [35, 8], [8, 35]].map(([x, y]) => (
      <g key={`${x}${y}`}><rect x={x} y={y} width="21" height="21" rx="5.5" fill="var(--color-tinta)" /><rect x={x + 6} y={y + 6} width="9" height="9" rx="2.5" fill={BLANCO} /></g>
    ))}
    <rect x="35" y="35" width="9" height="9" rx="2.5" fill={CARBON} /><rect x="47" y="47" width="9" height="9" rx="2.5" fill={CARBON} />
  </>),
  // Registrar falla: hoja con +
  registro: (<>
    {papel(8, 7, 36, 44, 8)}
    {linea(15, 16, 22)}{linea(15, 23, 14)}
    <circle cx="44" cy="46" r="13" fill={D("rojo")} /><circle cx="44" cy="43.5" r="13" fill={B("rojo")} />
    <path d="M44 37v13M37.5 43.500h13" stroke={BLANCO} strokeWidth="4.5" {...trazo} />
  </>),
};
DIBUJOS.resumen = DIBUJOS.dashboard;
DIBUJOS.seguimiento = DIBUJOS.planes;

export const hayIlustracion = (clave: string) => clave in DIBUJOS;

export function IlustracionModulo({ clave }: { clave: string }) {
  return (
    <svg viewBox="0 0 64 64" width="56" height="56" aria-hidden="true">
      <ellipse cx="32" cy="60" rx="20" ry="2.8" fill={PISO} />
      {DIBUJOS[clave] ?? DIBUJOS.ordenes}
    </svg>
  );
}
