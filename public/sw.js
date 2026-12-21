/*
 * Service worker de Factory (fase 1: instalable).
 * - Las páginas siempre se piden a la red; si no hay señal se muestra /sin-conexion.html.
 * - No guarda páginas ni datos de la empresa en el teléfono (muchos son teléfonos personales). Guardar órdenes,
 *   equipos y refacciones para leer sin señal es la fase 2, con su propia regla de qué se guarda y cuándo se borra.
 * Al cambiar este archivo, sube VERSION para que los teléfonos tomen la versión nueva.
 */
const VERSION = "factory-2";
const SIN_CONEXION = "/sin-conexion.html";

self.addEventListener("install", (evento) => {
  evento.waitUntil(caches.open(VERSION).then((c) => c.addAll([SIN_CONEXION, "/app/icono-192.png"])));
  self.skipWaiting();
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((c) => c !== VERSION).map((c) => caches.delete(c))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (evento) => {
  if (evento.request.mode !== "navigate") return;
  evento.respondWith(fetch(evento.request).catch(() => caches.match(SIN_CONEXION)));
});

// Avisos nativos (push): el servidor manda { titulo, cuerpo, url, etiqueta }; al tocarlo se abre esa pantalla.
self.addEventListener("push", (evento) => {
  let d = {};
  try { d = evento.data ? evento.data.json() : {}; } catch { d = {}; }
  evento.waitUntil(self.registration.showNotification(d.titulo || "Factory", {
    body: d.cuerpo || "",
    icon: "/app/icono-192.png",
    badge: "/app/icono-192.png",
    tag: d.etiqueta || undefined,
    data: { url: d.url || "/" },
  }));
});

self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  const destino = new URL((evento.notification.data && evento.notification.data.url) || "/", self.location.origin).href;
  evento.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((ventanas) => {
    for (const v of ventanas) {
      if (v.url.startsWith(self.location.origin) && "focus" in v) { v.navigate(destino); return v.focus(); }
    }
    return self.clients.openWindow(destino);
  }));
});
