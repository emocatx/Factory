/** Lo que el Resumen de Almacén necesita de cada planta (y de todas juntas, con id ""). Sin dependencias del servidor. */
export type PlantaResumen = {
  id: string; nombre: string;
  skus: number; piezas: number; valor: number; valorCrit: number; crit: number;
  entradas: number; movsEntradas: number; salidas: number; movsSalidas: number; hoy: number;
  top: { nombre: string; piezas: number }[];
  prioridad: { id: string; clave: string; descripcion: string; existencia: number; minimo: number }[];
};
