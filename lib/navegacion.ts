/** Páginas con la barra lateral (ver app/(app)/(general)/layout.tsx). */
export const SECCIONES = ["/resumen", "/ordenes", "/cerradas", "/registro", "/indicadores", "/analisis", "/planes", "/hojas-ruta", "/equipos", "/refacciones", "/almacen", "/historial", "/configuracion", "/usuarios"];
export const conBarra = (ruta: string) => SECCIONES.some((g) => ruta === g || ruta.startsWith(g + "/"));

/** Pantallas a las que se puede "regresar" con ?de=<clave> (ver components/Regreso.tsx). */
export const DESTINOS_REGRESO: Record<string, { href: string; texto: string }> = {
  resumen: { href: "/resumen", texto: "Resumen" },
  indicadores: { href: "/indicadores", texto: "Indicadores" },
  analisis: { href: "/analisis", texto: "Análisis de falla" },
  ordenes: { href: "/ordenes", texto: "Órdenes" },
  planes: { href: "/planes", texto: "Planes" },
};
