import { redirect } from "next/navigation";

/** El almacén de refacciones ahora vive en su propio espacio: /almacen. */
export default function Refacciones() {
  redirect("/almacen/inventario");
}
