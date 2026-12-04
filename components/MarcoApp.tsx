"use client";

import { createContext, useContext, useState } from "react";

/** Cookie que recuerda si el menú lateral está fijo (la lee el servidor para pintarlo bien desde el primer cuadro). */
export const COOKIE_MENU = "menu";

const Menu = createContext<{ fijo: boolean; alternar: () => void }>({ fijo: false, alternar: () => {} });
export const useMenuFijo = () => useContext(Menu);

/**
 * Marco de la app en escritorio: columna del menú + contenido. Con el menú plegado (56 px) se despliega al pasar el
 * mouse encima del contenido, con el resto atenuado; fijo (212 px) ocupa su columna y el contenido se recorre.
 * El cambio se hace una sola vez al fijar, no al pasar el mouse, así la planta 3D no se redimensiona en cada roce.
 */
export function MarcoApp({ fijoInicial, barra, children }: { fijoInicial: boolean; barra: React.ReactNode; children: React.ReactNode }) {
  const [fijo, setFijo] = useState(fijoInicial);
  function alternar() {
    const nuevo = !fijo;
    setFijo(nuevo);
    document.cookie = `${COOKIE_MENU}=${nuevo ? "fijo" : "plegado"}; path=/; max-age=31536000; samesite=lax`;
  }
  return (
    <Menu.Provider value={{ fijo, alternar }}>
      <div className={`lg:grid lg:gap-3 ${fijo ? "lg:grid-cols-[212px_minmax(0,1fr)]" : "lg:grid-cols-[56px_minmax(0,1fr)]"}`}>
        {barra}
        {children}
      </div>
    </Menu.Provider>
  );
}
