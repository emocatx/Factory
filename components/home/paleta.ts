// Colores de la escena 3D, tomados del sistema visual de Factory (app/globals.css):
// papel de fondo, azul de acción para lo seleccionado; los montacargas van verde si operan, amarillo si son
// de renta y rojo en Mantto. Las franjas del piso van en un amarillo apagado para no competir con la renta.
export const PALETA = {
  fondo: "#f5f5f7", piso: "#fbfbfd", base: "#e4e4ea", linea: "#a8c8f5", raya: "#ffffff",
  muro: "#ffffff", banda: "#8e8e95", pisoNave: "#d9dadf", pisoNaveSel: "#d6e6fb", pisoTaller: "#f6ecd9",
  amarillo: "#e6d3a3", franjaOscura: "#1d1d1f", poste: "#3e5c9a", viga: "#d9774a",
  madera: "#d6b07a", carton: "#d9b486", emplaye: "#cdd3dc", cargador: "#6e6e73", pantalla: "#0071e3",
  letrero: "#1d4fa8", rotuloOk: "#1f6f43", rotuloParo: "#b3262b", banco: "#6e6e73", gabinete: "#3a3a3c",
  cuerpo: "#1f9d55", paro: "#e5484d", renta: "#f59e0b", ok: "#1f9d55", torretaOk: "#34c759",
  estructura: "#48484a", estructuraClara: "#8e8e93", asiento: "#2c2c2e", rin: "#aeaeb2", llanta: "#1d1d1f",
  sel: "#0071e3", selSuave: "#e3eefc", arbol: "#9ccb9f", techo: "#c9ccd4", fachada: "#eef0f3",
  luz: 1.45, ambiente: 0.35, env: 0.45, ao: 2.6,
};

/** Modo oscuro (el del prototipo): carbón neutro con acento azul (el mismo de la interfaz); los estados se conservan. */
export const PALETA_OSCURA: typeof PALETA = {
  fondo: "#0f1112", piso: "#171a1c", base: "#0b0d0e", linea: "#5aaeff", raya: "#23282b",
  muro: "#24292c", banda: "#141719", pisoNave: "#1b1f22", pisoNaveSel: "#16283f", pisoTaller: "#2b2124",
  amarillo: "#8a6a1c", franjaOscura: "#0b0e16", poste: "#2b3f7a", viga: "#9a4a2a",
  madera: "#5e4a33", carton: "#5a4b3c", emplaye: "#3a4246", cargador: "#30373b", pantalla: "#5aaeff",
  letrero: "#1f5f86", rotuloOk: "#0f7a5f", rotuloParo: "#b3243f", banco: "#3e464b", gabinete: "#24292c",
  cuerpo: "#4ade80", paro: "#ff5a5f", renta: "#fbbf24", ok: "#4ade80", torretaOk: "#86efac",
  estructura: "#3e464b", estructuraClara: "#5c656a", asiento: "#0a0d18", rin: "#5c656a", llanta: "#05070d",
  sel: "#5aaeff", selSuave: "#10243d", arbol: "#1e3a33", techo: "#343b40", fachada: "#262c30",
  luz: 1.1, ambiente: 0.35, env: 0.35, ao: 3.4,
};

export type Paleta = typeof PALETA & { quieto: boolean; oscuro?: boolean };
