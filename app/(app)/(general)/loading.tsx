import { Esqueleto } from "@/components/ui";

/** Al cambiar de sección, la barra se queda y el contenido muestra esqueleto al instante. */
export default function Cargando() {
  return <Esqueleto filas={3} />;
}
