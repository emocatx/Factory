"use client";

import { createContext, useContext, useState } from "react";

/** Cookie que recuerda si el menú lateral está abierto (la lee el servidor para pintarlo bien desde el primer cuadro). */
export const COOKIE_MENU = "menu";

const Menu = createContext<{ abierto: boolean; alternar: () => void }>({ abierto: false, alternar: () => {} });
export const useMenu = () => useContext(Menu);

/**
 * Marco de la app en escritorio: columna del menú + contenido. Abrir el menú (212 px) recorre el contenido hacia el
 * lado en lugar de taparlo; cerrado (56 px) deja el máximo de espacio. El cambio ocurre con un clic, no al pasar el
 * mouse, así la planta 3D no se redimensiona con cada roce del cursor.
 */
export function MarcoApp({ abiertoInicial, barra, children }: { abiertoInicial: boolean; barra: React.ReactNode; children: React.ReactNode }) {
  const [abierto, setAbierto] = useState(abiertoInicial);
  function alternar() {
    const nuevo = !abierto;
    setAbierto(nuevo);
    document.cookie = `${COOKIE_MENU}=${nuevo ? "abierto" : "plegado"}; path=/; max-age=31536000; samesite=lax`;
  }
  return (
    <Menu.Provider value={{ abierto, alternar }}>
      <div className={`lg:grid lg:gap-3 lg:transition-[grid-template-columns] lg:duration-200 lg:ease-out motion-reduce:lg:transition-none ${abierto ? "lg:grid-cols-[212px_minmax(0,1fr)]" : "lg:grid-cols-[56px_minmax(0,1fr)]"}`}>
        {barra}
        {children}
      </div>
    </Menu.Provider>
  );
}
