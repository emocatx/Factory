import type { MetadataRoute } from "next";
import { PALETA } from "@/components/home/paleta";

/**
 * Factory como app instalable (PWA): en Android se instala desde Chrome y en iPhone con Compartir › Agregar a pantalla
 * de inicio. Mismo código que la web, sin tienda de apps; se actualiza sola. El fondo es el papel claro de la interfaz (el mismo de la planta 3D).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Factory",
    short_name: "Factory",
    description: "Mantenimiento: fallas, órdenes, equipos y almacén.",
    lang: "es-MX",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: PALETA.fondo,
    theme_color: PALETA.fondo,
    icons: [
      { src: "/app/icono-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app/icono-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app/icono-adaptable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Registrar falla", url: "/registro", icons: [{ src: "/app/icono-192.png", sizes: "192x192" }] },
      { name: "Órdenes", url: "/ordenes", icons: [{ src: "/app/icono-192.png", sizes: "192x192" }] },
    ],
  };
}
