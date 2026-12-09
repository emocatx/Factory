/** Iconos de línea de las tarjetas de acción del almacén (24 px, trazo del color del texto). */
const base = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

export const IcCaja = () => <svg {...base}><path d="M12 3l8 4v10l-8 4-8-4V7z" /><path d="M4 7l8 4 8-4M12 11v10" /></svg>;
export const IcLapiz = () => <svg {...base}><path d="M4 20l1-4L16.5 4.5a2 2 0 013 3L8 19z" /><path d="M14 7l3 3" /></svg>;
export const IcEntrada = () => <svg {...base}><path d="M12 4v12M7 11l5 5 5-5M5 20h14" /></svg>;
export const IcSalida = () => <svg {...base}><path d="M12 20V8M7 13l5-5 5 5M5 4h14" /></svg>;
export const IcDevolucion = () => <svg {...base}><path d="M4 12a8 8 0 108-8H7M7 1v6h6" /></svg>;
export const IcConteo = () => <svg {...base}><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V3h6v1M9 12l2 2 4-4" /></svg>;
