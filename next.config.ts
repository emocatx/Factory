import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // El programa anual (≈2,700 activos con sus planes) viaja en una sola acción de servidor (~0.5 MB).
  // staleTimes: al volver a una pantalla ya visitada se muestra al instante lo que se vio hace menos de 30 s (EnVivo y las
  // acciones del servidor invalidan esa copia cuando hay cambios), en lugar de recargarla desde cero en cada clic.
  experimental: { serverActions: { bodySizeLimit: "4mb" }, staleTimes: { dynamic: 30, static: 180 } },
  async headers() {
    return [
      // El service worker no se guarda en caché: así los teléfonos toman cada versión nueva al abrir la app.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
