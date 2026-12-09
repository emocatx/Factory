import { Esqueleto } from "@/components/ui";

/**
 * Al tocar un vínculo de Almacén (también Entrada o Salida desde el QR) la pantalla responde de inmediato con este
 * esqueleto, sin perder la barra lateral, mientras el servidor arma la página.
 */
export default function CargandoAlmacen() {
  return <Esqueleto filas={4} />;
}
