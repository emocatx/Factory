/**
 * Íconos de línea fina (24×24, un solo color: el del texto) para la barra inferior y la hoja de «Módulos» del celular.
 * Trazo de 1.6 y puntas redondeadas, sin relleno: sobrios, del mismo estilo en toda la app.
 */
const DIBUJOS: Record<string, React.ReactNode> = {
  ordenes: (<><rect x="5" y="4" width="14" height="17" rx="2.5" /><path d="M9 4V3h6v1" /><path d="M9 10h6M9 14h6M9 18h3" /></>),
  planes: (<><rect x="3.5" y="5" width="17" height="15.5" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" /><path d="M9 15.5l2 2 4-4" /></>),
  equipos: (<><path d="M3 17v-7h6l2 3h2v4" /><path d="M6 10V6h5" /><path d="M17 4v15M17 18h4" /><circle cx="7" cy="18" r="1.8" /><circle cx="13" cy="18" r="1.8" /></>),
  analisis: (<><rect x="4" y="10" width="3.5" height="10" rx="1" /><rect x="10.25" y="5" width="3.5" height="15" rx="1" /><rect x="16.5" y="13" width="3.5" height="7" rx="1" /></>),
  indicadores: (<><path d="M4 17a8 8 0 0 1 16 0" /><path d="M12 17l3.5-4.5" /><circle cx="12" cy="17" r="1.2" /><path d="M6.5 12.5l1 .8M12 8.5v1.2M17.5 12.5l-1 .8" /></>),
  cerradas: (<><rect x="5" y="4" width="14" height="17" rx="2.5" /><path d="M9 4V3h6v1" /><path d="M9 13.5l2.2 2.2L15.5 11" /></>),
  dashboard: (<><rect x="4" y="4" width="7" height="7" rx="2" /><rect x="13" y="4" width="7" height="7" rx="2" /><rect x="4" y="13" width="7" height="7" rx="2" /><rect x="13" y="13" width="7" height="7" rx="2" /></>),
  inventario: (<><path d="M12 3l8 4v10l-8 4-8-4V7z" /><path d="M4 7l8 4 8-4M12 11v10" /></>),
  transacciones: (<><path d="M4 8h14M15 5l3 3-3 3" /><path d="M20 16H6M9 13l-3 3 3 3" /></>),
  alertas: (<><path d="M12 4l9 16H3z" /><path d="M12 10v4M12 17h.01" /></>),
  accesos: (<><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" /><path d="M9 12l2.2 2.200L15 10.5" /></>),
  historial: (<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.500V12l3 2" /></>),
  configuracion: (<><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.600l2.1 2.100M16.3 16.300l2.1 2.100M5.6 18.400l2.1-2.100M16.3 7.700l2.1-2.1" /></>),
  usuarios: (<><circle cx="9" cy="8" r="3" /><path d="M3.5 19c0-3.5 2.5-5.5 5.5-5.500s5.5 2 5.5 5.5" /><circle cx="17" cy="9" r="2.5" /><path d="M16 13.500c2.8 0 4.5 1.8 4.5 4.5" /></>),
  etiquetas: (<><rect x="4" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" /><path d="M14 14h2.500v2.500M20 14v.01M14 20h.01M17 20h3v-2" /></>),
  registro: (<><path d="M13.5 20.500H7a2 2 0 0 1-2-2v-14a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v6" /><path d="M9 9h5M9 13h3" /><circle cx="17.5" cy="17.5" r="3.5" /><path d="M17.5 15.500v4M15.5 17.500h4" /></>),
};
DIBUJOS.resumen = DIBUJOS.dashboard;
DIBUJOS.seguimiento = DIBUJOS.planes;

export function IconoLinea({ clave, tam = 24 }: { clave: string; tam?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={tam} height={tam} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {DIBUJOS[clave] ?? DIBUJOS.ordenes}
    </svg>
  );
}
