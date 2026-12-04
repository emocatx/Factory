/** Páginas con la barra lateral (ver app/(app)/(general)/layout.tsx). */
export const SECCIONES = ["/resumen", "/ordenes", "/cerradas", "/registro", "/indicadores", "/analisis", "/planes", "/equipos", "/historial", "/configuracion", "/usuarios"];
export const conBarra = (ruta: string) => SECCIONES.some((g) => ruta === g || ruta.startsWith(g + "/"));
