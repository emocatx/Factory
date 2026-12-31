# Factory: producto y modelo de negocio

Documento vivo. Se actualiza cada vez que una decisión cambia lo que es núcleo, configuración o módulo.
Última actualización: 2026-10-28 (plantilla de nave).

## 1. Qué estamos construyendo

Factory nace como un sistema a la medida para **CAB Logistics** (mantenimiento de una flota grande de
montacargas y equipos en muchos almacenes). Al mismo tiempo es la **base de un producto por suscripción**
para cualquier empresa que mantenga equipos.

**Regla de oro:** un solo código y una sola base de datos para todos los clientes. Nunca se escribe
"si la empresa es CAB, haz esto": todo lo de CAB es configuración o un módulo encendido. Así cada mejora
para CAB también mejora el producto.

## 2. Las cuatro capas

| Capa | Qué contiene | Quién la cambia |
|---|---|---|
| **1. Núcleo** | Órdenes, equipos, ubicaciones, roles, alcance, indicadores (MTTR, MTBF, disponibilidad), análisis de falla, planes, usuarios autogestionados, importación | El equipo de Factory, igual para todos |
| **2. Configuración** | Nombres ("Almacén", "Planta"…), metas, interruptores (alcance por almacén), catálogos de fallas, logo | El admin de cada empresa, sin código |
| **3. Módulos activables** | Resumen 3D, coberturas temporales, metas por almacén, integraciones (SAP, WhatsApp) | Se encienden por empresa; sirven para planes de precio |
| **4. A la medida** | Lo que pide un cliente específico | Se construye como módulo genérico, apagado para los demás |

**Versión exclusiva:** solo como *instancia dedicada* (mismo código, servidor y base de datos propios) para
un cliente que exija aislamiento total. Se cobra como premium; no se mantiene un código aparte.

## 3. Empresas (multi-tenant)

- Cada empresa (tenant) solo ve sus datos: lo garantiza la base de datos (RLS), no las pantallas.
- Una empresa nueva se crea sola (`crear_organizacion`) y su admin da de alta a su gente.

## 4. Personas: rol + alcance

Cada persona tiene un **rol** (qué puede hacer) y un **alcance** (dónde): sus áreas y sus almacenes.
La regla de los dos: **nadie da más de lo que tiene**.

| Rol | Ve | Hace | Da de alta a |
|---|---|---|---|
| Admin | Todo | Todo, incluida la configuración | Cualquier rol |
| Gerente | Todo | Solo consulta y análisis; gestiona personas, almacenes y responsables. No opera órdenes | Coordinador, supervisor, técnico, operaciones, lector |
| Coordinador | Sus almacenes | Registra y asigna; no inicia ni cierra | Supervisor, técnico, operaciones, lector (en sus almacenes) |
| Supervisor | Sus almacenes | Registra, asigna, atiende y cierra | Técnico, operaciones (en sus almacenes) |
| Técnico | Sus almacenes | Registra, inicia y cierra | — |
| Operaciones | Sus almacenes | Levanta solicitudes y les da seguimiento | — |
| Lector | Sus almacenes o todos | Solo consulta | — |

- **Alcance por almacén** (`tenants.alcance_por_almacen`): se enciende por empresa. Apagado, cada quien
  ve todos los almacenes de sus áreas (útil para empresas chicas).
- **Todos los almacenes** (`usuarios_perfiles.todos_almacenes`): para planeación o un coordinador
  nacional. Solo lo otorgan admin y gerente.
- **Asignaciones** (`usuarios_almacenes`): almacén, responsable del almacén y vigencia (coberturas temporales).
- **Si alguien se va**, el admin o el gerente reasignan a su gente y sus almacenes.
- **Dónde se asigna:** Usuarios › "Plantas" de cada persona (solo admin): "Todas las plantas" o las que se elijan.
  Admin y gerente ven todas por su rol. Quien no tiene planta, con el alcance encendido, no ve datos.
- **CAB (2026-12-09):** alcance encendido. R y Rolando Royer son administradores (todas las plantas); los tres
  técnicos (Alberto Higareda, Armando Valadez, Uriel Romero) ven solo CDN 2: sus equipos, órdenes, planes y almacén.
- **Bitácora por planta** (Historial › Movimientos, aplicada 2026-12-09, `20261209000001_bitacora_por_planta.sql`):
  equipos y órdenes por su planta o la de su equipo, programa por su equipo, plantas por su id, materiales para todos,
  cambios de personas solo para quien ve todas las plantas.

## 5. Reglas de operación

- **Almacén de la orden:** se toma del equipo al registrarla y no cambia.
- **Traslado de equipo:** las órdenes abiertas las termina el almacén de origen; las nuevas caen en el
  nuevo almacén. El historial se queda donde ocurrió.
- **Metas:** una por empresa (lo que usa CAB). Metas por almacén quedan como módulo opcional.
- **Periodo y almacén** viajan entre páginas (Resumen, Órdenes, Indicadores, Análisis).

### Hallazgos automáticos (fase 1)

Frases con un número, su base y una acción a un clic, calculadas con reglas sobre los datos del pilar
(`lib/hallazgos.ts`; la carga, con los permisos de quien mira, en `lib/hallazgosDatos.ts`). Cada regla se calla si no
hay evidencia suficiente. Se ordenan por urgencia y, dentro de la misma, por horas de paro.

| # | Hallazgo | Aparece cuando | Acción | Quién lo ve |
|---|---|---|---|---|
| 1 | Órdenes sin asignar | Pendientes sin técnico por más de 24 h (avisa cuántas vienen del historial importado) | Asignar | Admin, supervisor, coordinador |
| 2 | Preventivos vencidos | Servicios con más de 7 días de atraso, por almacén | Ver calendario | Todos |
| 3 | Falla repetitiva | Un componente junta ≥30 % de las fallas de 30 días (mínimo 5 fallas y 3 del componente) y no hay plan con su nombre | Crear plan (prellenado) / Ver análisis | Todos |
| 4 | Equipo reincidente | ≥3 fallas en 30 días, o el mismo componente falla ≥2 veces a menos de 30 días de repararse | Ver en análisis | Todos |
| 5 | Órdenes sin movimiento | Asignadas o en proceso sin cambios por más de 7 días | Revisar órdenes | Admin, supervisor, coordinador |
| 6 | Calidad del dato | ≥20 % de las fallas cerradas en 30 días sin componente o sin causa (mínimo 5 cerradas) | Ver análisis | Admin, supervisor, coordinador |

- El componente sale de la falla capturada; si no lo trae, de palabras de la descripción ("rueda", "llanta", "batería"…).
  La familia del equipo sale de su categoría (programa anual); si no la tiene, del nombre ("Transpaleta…").
- Dónde: Resumen (tarjeta con los 3 primeros; en la planta 3D, botón "Hallazgos" que abre un panel), y Planes (solo
  la falla repetitiva, como sugerencia de plan).
- Pendiente: fase 2 (guardar "no aplica" por 30 días y medir el antes y el después de cada plan creado desde un
  hallazgo) y fase 3 (resumen semanal por correo o WhatsApp).

## 6. Generalización pendiente (lo que hoy es de CAB)

| Hoy | Hacia el producto |
|---|---|
| Pilares fijos en la base de datos (Móviles, Dorsales, Críticos, Infraestructura) | **Áreas opcionales** por empresa. Con una sola área la app oculta ese nivel |
| Almacenes de un nivel | **Ubicaciones en niveles** (empresa → sitio → almacén/zona) |
| Tipo de equipo deducido del modelo (montacargas) | **Categorías de equipo** configurables (montacargas, compresor, minisplit, rack, andén…) |
| Importación con el formato de Power Apps de CAB | Plantilla genérica de importación |
| Programa anual en el formato CABLOMTO-F01 | Hecho: **importador único** con plantilla Factory, mapeo de columnas guardado por empresa y CABLOMTO como traductor |
| Textos y folios pensados para CAB | Configuración por empresa |

### Sin pilares: la planta es la división principal (2026-12-03)

Los pilares (Móviles, Críticos, Infraestructura) se eliminan. La empresa es el cliente (el tenant); dentro de ella
agrega las **plantas** que tenga (una la pyme, varias la empresa consolidada). Las plantas son los almacenes de hoy
(CDN 1, CDN 2…) y se pueden agregar más. Cada planta tiene sus equipos, su plan de mantenimiento, el seguimiento del
plan (el programa semanal) y la gente asignada a ella.
- Entrada: tras iniciar sesión se elige la planta (con una sola, se entra directo) y el dashboard que hoy abre cada
  pilar pasa a ser el de la planta. Se conserva toda la lógica de planes, programa e indicadores; solo cambia el eje.
- Base: el pilar de `bitacora`, `modos_falla`, `ordenes_mantenimiento`, `origenes_falla`, `planes_mantenimiento`,
  `programa_mantenimiento`, `usuarios_perfiles` y las vistas se reemplaza por la planta; `pilares_actuales()` y las
  políticas RLS se reescriben con la planta. Va por fases y cada una con OK explícito, porque la base local es la de
  producción: primero migración aditiva, después el código y al final se quita el pilar.
- Lo ya cargado (equipos, planes y órdenes) se conserva en su planta.
- CDN 4 y CDN 6 se quitan por completo: sus equipos y sus órdenes (CDN 6 trae 188) se borran con la planta.
- Opciones solo para admin, con confirmación (escribir el nombre de la planta), simuladas antes y con registro en la
  bitácora de quién las hizo y cuánto se borró: **eliminar planta** (equipos, planes, programa y órdenes) y **vaciar
  equipos de una planta** (borra también sus órdenes) para volver a cargarlos con el importador.

### Registro rápido, QR en los equipos y refacciones (plan, 2026-12-03)

Definido con el cliente. **QR de equipos construido el 2026-12-07** (ver abajo); el resto sigue sin construir.
- **Contexto de planta:** un selector de planta fijo arriba, con "Todas las plantas" para los dashboards. Con "Todas" no
  se registran fallas (el botón sale desactivado: "Elige una planta"); con una planta elegida, "Registrar falla" queda
  siempre a un toque, también en celular.
- **QR en cada equipo:** dirección fija por equipo (código corto, no secuencial). El QR no se guarda: se genera de esa
  dirección, así que todos los equipos lo tienen desde el alta. Al escanear con la cámara del celular abre el equipo
  (pide iniciar sesión) con las opciones: iniciar el preventivo programado, registrar una falla (con los mismos datos
  del ingreso manual), revisión o inspección y ver historial. El QR no da acceso por sí solo: manda el rol y las plantas
  de cada persona.
- **Placa:** metálica, mediana (como una placa de datos de equipo), grabada. Se exporta en SVG y PNG de alta resolución,
  con el nombre, el SAP y la planta, y también en hoja de etiquetas por planta. Contraste alto, corrección de errores
  alta y dirección corta. No se imprime ni se graba nada hasta tener un dominio definitivo: un QR en metal con un dominio
  provisional no se puede corregir.
- **Conexión:** en las plantas hay datos móviles; no se necesita modo sin conexión.
- **Refacciones y costos (misma app, módulo aparte, rol nuevo de almacenista):** por ahora Factory registra consumos y
  costos, no duplica el inventario de SAP. Catálogo de materiales con precio (carga por Excel desde SAP), salidas con
  destino (equipo, orden o consumo general) y líneas de costo en órdenes y servicios del programa (refacción, servicio
  externo o solped) con su número de SAP, monto y proveedor. Reportes: gasto por planta, equipo y mes, y preventivo contra
  correctivo.
- **SAP:** hoy es ECC y TI no permite gateway ni conexiones externas; la migración a S/4HANA no tiene fecha (no antes de
  2027). Factory opera solo, sin conexión a SAP: 1) guarda los números de SAP (orden, aviso, solped, pedido); 2) puente con
  archivos en los dos sentidos (exportar al formato de las macros de SAP y cargar reportes de SAP). La conexión real
  queda para después de la migración y detrás de una capa propia.
- **Quién reporta:** la gente de planta escanea el QR, reporta la falla (queda pendiente), mantenimiento la ve en el panel
  y la asigna, y el técnico la atiende. Es el flujo de órdenes de hoy (pendiente, asignada, en proceso, cerrada).
- **Orden:** quitar el pilar, contexto de planta y registro rápido, QR, y al final refacciones y costos.

### Almacén y QR: lo decidido y construido (2026-12-07)

- **Resumen de Almacén:** una tarjeta general y una tarjeta chica por planta, todas visibles y ordenables (críticos, valor,
  salidas, entradas, piezas). Al pulsar una se entra a esa planta.
- **Acceso en dos niveles:** el administrador ve todas las plantas; el almacenista solo la suya. Inventario,
  Transacciones, Indicadores y Alertas existen solo dentro de una planta; sin acceso a otra planta se avisa y no se muestra nada.
- **Indicadores del almacén (2026-12-09)**, por planta y periodo (Este mes, 3 meses, 12 meses; se compara con el periodo
  anterior del mismo largo, el mes contra el mes anterior al mismo día). Gasto = salidas menos devoluciones al costo de
  cada movimiento; compras = entradas. Arriba: gasto, compras, valor del inventario (con rotación anualizada),
  cobertura en días (valor entre el gasto diario de 90 días), bajo mínimo (cuántos de clase A y cuántos en cero) y
  dinero parado (existencia sin salida en 180 días). Abajo: compras contra gasto por mes; en qué se gasta (categoría y
  su cambio); para qué se usó (orden, equipo, uso general, sin dato); los materiales que hacen el 80% del gasto
  (Pareto); gasto por equipo; día de la semana con más gasto; por reponer (clase A primero, días que alcanza y cuánto
  pedir: hasta el máximo, o dos veces el mínimo si no hay máximo); y la lista de dinero parado. Si el historial no
  cubre el periodo anterior o los 6 meses, se dice ("historial desde 4 ago") en vez de dar un % engañoso. Se quitó
  "Stock contra críticos" (comparaba piezas de distinto tipo entre plantas y no ayudaba a decidir).
- **Verde único:** el verde de estado de Almacén (`#34c759`, oscuro `#30d158`) es ahora el verde de toda la app y de la planta 3D.
- **QR de equipos (construido):** columna `equipos.codigo_qr` (8 caracteres sin 0/O ni 1/I/L, al azar, única en todo el
  sistema), asignada a los 457 equipos y a los nuevos. El QR apunta a `/e/<código>` con la dirección de
  `NEXT_PUBLIC_SITE_URL` (por omisión el dominio de Vercel); no se guarda, se dibuja al vuelo (`lib/qr.ts`, librería
  `qrcode`, corrección de errores alta, siempre negro sobre blanco).
  - `/e/<código>`: pide iniciar sesión y muestra el equipo con **Registrar falla** (precarga planta y equipo en
    `/registro?equipo=`; no se ofrece si ya está detenido o de baja), **Ver órdenes** y las últimas cinco órdenes. La RLS
    decide qué equipos ve cada persona: uno ajeno se ve igual que uno inexistente.
  - `/equipos/etiquetas` (solo administrador): hoja por planta o de un equipo, lista para imprimir (3 por fila, en blanco
    y negro). `/e/<código>/qr` descarga el SVG.
  - Etiquetas de papel o vinil por ahora; las placas de metal grabadas esperan a tener dominio propio.
  - **QR de refacciones (construido 2026-12-08):** el QR apunta a `/almacen/m/<id del material>` (no necesita columna
    nueva). Esa pantalla muestra la existencia del material en cada planta que la persona ve y, por planta, **Entrada** y
    **Salida**, que abren Transacciones con el tipo y el material ya elegidos (`?material=&mov=`). La etiqueta lleva QR,
    número de refacción (clave), descripción, unidad, ubicación y planta. `/almacen/etiquetas` (quien entra a Almacén):
    hoja por planta, filtrable con la búsqueda, ordenada por ubicación para pegarlas recorriendo el almacén, en hojas de
    48 (16 por página impresa); en el menú de Almacén (**Etiquetas QR**), desde Inventario y desde el material. Sin planta elegida muestra las
    plantas que tienen refacciones con su número de etiquetas. En pantalla cada etiqueta abre lo mismo que su QR (para
    probar sin celular). Al escanear se elige qué hacer: **Entrada**, **Salida** o **Devolución** por planta, o
    **Editar material** (abre la edición en Inventario con `?editar=`).
  - **Formato de impresión** (refacciones y equipos), junto a "Imprimir": **Hoja carta** (impresora normal, varias por
    hoja) o **térmica** (Zebra y similares): **76 × 25 mm (3 × 1 in)**, 101 × 76 mm (4 × 3 in), 101 × 51 mm (4 × 2 in) u **Otra medida** en mm. Las etiquetas de refacciones (Almacén) proponen 3 × 1 in mientras esa computadora no haya elegido otro formato.
    En térmica sale una etiqueta por página del tamaño del rollo (`@page`) y nada más de la pantalla, para no gastar
    etiquetas en blanco; letra proporcional al alto. Cada computadora recuerda su formato (cada una tiene su
    impresora). El navegador no deja que la página elija la impresora: se elige la Zebra una vez en la ventana de
    impresión, con márgenes «Ninguno», y el navegador la recuerda. La impresión directa con Zebra Browser Print se
    quitó el 2026-12-24 (no se usaba); solo queda la impresión por el navegador.
  - **Imprimir una sola etiqueta (2026-12-09):** al tocar una etiqueta de la hoja se abre una ventana con su vista, el
    formato (el mismo que se recuerda por computadora) y cuántas copias; "Imprimir N etiquetas" saca solo esas copias,
    una por etiqueta del tamaño del rollo (o varias por hoja en hoja carta). En refacciones, "Abrir" lleva a lo que abre su QR.
    En hoja carta el QR se ajusta al ancho de la etiqueta y ya no se corta.
  - **Falta:** revisión o inspección desde el QR; lector dentro de la app (hoy se escanea con la
    cámara del celular).

### Servicio preventivo en campo: iniciar y terminar desde el QR (2026-12-10)
Decidido con el cliente; **código publicado y migración `20261210000003_servicio_en_campo.sql` aplicada el 2026-12-11**
(probada antes con rollback: asignar, iniciar, rechazos, terminar, horas; el aviso de seguridad de Supabase no marca nada nuevo).
- Al escanear el QR del equipo, si el programa tiene un servicio abierto aparece su tarjeta: **Hoy toca**, **Pendiente
  desde…** (vencido) o **Próximo**. Iniciar lo hace la persona asignada o un supervisor; pasa a "en ejecución" y guarda
  la hora de inicio.
- **Un mantenimiento lo hacen de 2 a 4 personas.** Al terminar se marcan todas; cualquiera de ellas puede cerrar y anotar
  a las demás, pero un técnico solo cierra si él mismo está entre las anotadas. Admin, supervisor y coordinador también
  cierran (anotan a quien lo hizo). Quedan en `programa_ejecutores`.
- Un técnico ya no completa por la vía directa de la lista (`cambiar_estatus_programa`): solo con `terminar_servicio`.
  Los editores conservan el cierre directo para capturar servicios pasados.
- **Horas por persona** (`v_programa_horas`): tiempo corrido entre iniciar y terminar, para cada persona anotada. Aún no
  hay pantalla; la vista queda lista.
- **Alerta "Hoy toca N mantenimientos"** en los hallazgos del Resumen (regla `hoy_toca`, la primera en el orden): lo
  abierto con fecha de hoy y lo que ya está en ejecución.
- El plan se carga una vez por año: los equipos ya existentes (mismo SAP) no se duplican; un plan nuevo solo agrega fechas.
- **Pendiente:** quién cierra si nadie de los dos tiene celular, horas hombre en una pantalla, avisos push, y el
  importador del programa (ver bitácora del 2026-12-10, simulación del CDN2 2027).

### Inventario global: un material, datos por planta (2026-12-08)

- **Un solo código por material para toda la empresa** (`materiales`); cada planta guarda aparte su existencia (suma de
  movimientos), mínimo, máximo, ubicación y clasificación ABC (`materiales_bodega`). Un material configurado en una
  planta aparece en su inventario aunque tenga existencia 0. Al dar de alta un material que ya existe se completa lo que
  le falte y no se pisa lo capturado.
- **Carga inicial** (`/almacen/cargar`, solo administrador): `Global_Inventoryx.csv` (existencia actual por planta) y
  `Kardex.csv` (entradas y salidas). Se leen en el navegador, solo entran las plantas que existen en el sistema (hoy
  CDN 1, CDN 2 y CDN 3; CDN5, CDN6 y AS-RS se ignoran), se simula en la base y se confirma. El Kardex queda como
  historial y un movimiento `inicial` por planta y material deja la existencia igual a la del Global (`ajuste` si el
  Kardex suma más). Entra solo en plantas sin movimientos: no se duplica.
- **Plantilla de Factory (vía estándar para cualquier cliente):** en `/almacen/cargar` se descarga un libro de Excel con
  las hojas Inventario (planta, clave, descripción, unidad, categoría, costo, existencia, mínimo, máximo, ubicación,
  clasificación; lo mínimo es planta, clave, descripción y existencia), Movimientos (opcional), Plantas (lista desplegable
  con los nombres del sistema) e Instrucciones. Se sube llena y pasa por la misma simulación y confirmación. Los CSV
  Global y Kardex quedan como vía alterna para quien ya los tiene. Código: `lib/plantillaInventario.ts`.
- **Inventario, edición de materiales (2026-12-08):** la búsqueda filtra en vivo mientras se escribe (sin recargar; las tablas
  de Existencias y Materiales escuchan la cabecera). Un clic en la fila de un material abre su edición con todos los datos; al
  capturar en "Nuevo material" una clave que ya existe se abren sus datos. Se quitó la tarjeta "Edición y baja" (redundante).
  La carga muestra cuántos materiales cuadran con el Kardex y las filas con máximo bajo el mínimo; la existencia que queda es siempre la del Global.
- **Reglas de consolidación:** descripción, unidad, categoría y costo del catálogo son los más comunes entre plantas
  (descripción: la más larga si empatan; costo: el mayor si empatan). Cada movimiento conserva el costo de su planta.
  Si el máximo queda por debajo del mínimo se descarta el máximo.
- **Falta:** editar mínimo, máximo y ubicación por planta desde la pantalla (la función `guardar_config_material` ya
  existe), dar de alta un material avisando que ya existe en otra planta, y las plantas que no son CDN 1 a 3.

#### Plan para quitar el pilar por completo (2026-12-03)

Inventario de lo que sigue ligado al pilar. Base: columnas `equipos.tipo_pilar`, `ordenes_mantenimiento.pilar`,
`planes_mantenimiento.pilar`, `programa_mantenimiento.pilar`, `bitacora.pilar`, `modos_falla.pilares`,
`origenes_falla.pilares`, `usuarios_perfiles.pilares`, `tenants.pilares_activos`, `private.folio_secuencias.pilar`;
el tipo `public.pilar`; 4 vistas (`v_ordenes_detalle`, `v_programa`, `v_plan_equipos`, `v_disponibilidad_almacen`);
10 políticas RLS (órdenes, bitácora, planes, programa y la jerarquía de perfiles); 2 reglas (`orden_destino_valido`,
`orden_cierre_completo`); 7 índices; y 28 funciones, entre ellas `pilares_actuales`, `siguiente_folio`,
`cargar_programa_anual`, `simular_programa_anual`, `importar_historial_fallas`, `indicadores`, `resumen_ordenes`,
`resumen_programa`, `tendencia_ordenes`, `top_fallas` y `distribucion_origen`. Código: 64 archivos (24 de las páginas
del pilar, 6 de las generales, 14 de `lib/` y 18 de `components/`), más la ruta `/p/[pilar]`.
Sin pilar, la planta (almacén) es el único eje:
- Equipos: un equipo es de una planta. Si ya existe (por SAP, clave o nombre en esa planta) no se vuelve a cargar; el
  importador solo crea los nuevos y evalúa el plan.
- Permisos: rol + plantas asignadas (`usuarios_almacenes`); desaparece `pilares_actuales()`.
- Modos y orígenes de falla, y planes: de la empresa, iguales en todas las plantas.
- Folio de órdenes: un solo consecutivo por empresa.
Se hace en tres pasos para no romper producción: (1) expandir: funciones nuevas sin pilar, políticas por planta y
columnas de pilar opcionales, compatible con el código actual; (2) subir el código sin pilar; (3) contraer: borrar
columnas, vistas viejas, funciones con pilar y el tipo. Cada paso se simula antes de aplicarlo.

### Plan de construcción para dejar la app lista para vender (2026-12-04)

Todavía no se vende: el objetivo es dejarla lista. Orden de trabajo y decisiones:
1. **Limpieza (en curso):** quitar del todo el pilar de la base (paso 3 "contraer"), llamar "planta" a lo que hoy se
   llama almacén en la interfaz (la palabra "Almacén" queda para las refacciones), índices y políticas duplicadas,
   tablas viejas. Activar en Supabase la protección contra contraseñas filtradas (se hace en su panel).
2. **Almacén de refacciones (siguiente):** ver su diseño abajo. Solo registros: consumos y costos, sin duplicar el
   inventario de SAP.
3. **QR en los equipos y registro rápido** (ya definido arriba): dirección fija por equipo, opciones al escanear,
   placa metálica; no se graba nada hasta tener dominio definitivo.
4. **Avisos:** al reportarse una falla y al asignarse una orden, un correo (después, WhatsApp). Cada persona elige
   qué recibe. Empezar con correo porque no cuesta por mensaje.
5. **Fotos en las órdenes: después.** Por ahora puros registros. Cuando llegue el momento: almacenamiento de objetos
   (no en la base), fotos comprimidas en el teléfono (unos 300 KB cada una), carpeta por empresa, direcciones privadas
   con vencimiento y retención por plan. Estimación con la actividad de hoy (unas 20 órdenes al mes): menos de
   0.3 GB al año con 3 fotos por orden. Con fotos de cada preventivo (miles al año) serían de 1 a 5 GB por año.
   Opciones a comparar entonces: el almacenamiento de Supabase (100 GB incluidos en el plan Pro, luego unos
   0.02 USD por GB al mes), Cloudflare R2 (unos 0.015 USD por GB al mes y sin cobro por descargas) o Backblaze B2
   (unos 0.006 USD por GB al mes); confirmar precios vigentes al decidir. Un servidor propio no conviene al inicio.
   Hoy la base completa pesa 36 MB, así que los registros no son problema de espacio.
6. **Exportar todo a Excel** (órdenes, historial, indicadores), pantalla para asignar personas a plantas, y un
   ambiente de demostración con datos de ejemplo separado de producción.
7. **Rendimiento con más datos:** mover los cálculos de los tableros del servidor de la app a la base.

#### Almacén de refacciones (diseño)

Módulo propio, con su rol de almacenista, ligado a equipos, órdenes y plantas. Factory registra lo que entra, lo que
sale y cuánto cuesta; no sustituye el inventario de SAP.
- **Datos:** `bodegas` (nombre y, si aplica, la planta a la que sirve), `materiales` (clave SAP, descripción, unidad,
  costo unitario, mínimo y máximo, ubicación en la bodega), `existencias` (bodega, material, cantidad) y `movimientos`
  (entrada, salida, ajuste o devolución, con cantidad, costo unitario del momento, persona, fecha, número de SAP o
  vale y destino: una orden, un servicio del programa, un equipo o consumo general). La existencia sale de los
  movimientos. Todas llevan `tenant_id` y RLS.
- **Pantallas:** "Refacciones" en el menú, con Existencias (alerta de bajo mínimo), Movimientos, Materiales
  (importar desde Excel) y Costos (por equipo, planta y mes). En la orden, un bloque de "Material usado" que suma su costo.
- **Fases:** 1) materiales, bodegas, existencias y movimientos con carga por Excel; 2) material usado en órdenes y
  servicios y reporte de costos; 3) solicitudes del técnico y surtido del almacenista, con números de solped y pedido;
  4) reportes y alertas.

### Programa semanal de mantenimiento preventivo (2026-10-31)

Cada fecha programada de cada plan en cada equipo es un servicio del programa (`programa_mantenimiento`), con su
responsable y estatus. Lo llena el importador con las fechas del archivo (columnas de semana del CABLOMTO o la columna
"Fechas programadas" de la plantilla Factory); el planeador las revisa antes (semana por semana, años mal capturados,
frecuencias que no cuadran).
- Estatus: programado → asignado (técnico o supervisor del pilar y almacén) → en ejecución → completado (fecha real,
  no futura; recorre el último servicio del plan). También reprogramado (nueva fecha y motivo; se guarda la original)
  y no realizado (motivo). Vencido no se captura: es lo abierto de semanas anteriores.
- Asignan admin, supervisor y coordinador; el técnico solo cambia lo asignado a él (funciones `asignar_programa` y
  `cambiar_estatus_programa`, que validan rol, empresa, pilar y almacén).
- Cumplimiento: completados entre programados a la fecha, medido contra la fecha original del programa (reprogramar
  no oculta el atraso); a tiempo = completado a más tardar el domingo de su semana. Avance de la semana y del mes,
  vencidos y reprogramados, por almacén y por responsable (`resumen_programa`).
- Vencidos: todo lo abierto con fecha de una semana anterior a la actual, **de cualquier año** (no solo el periodo
  que se mide), para que la cifra cuadre con la lista de vencidos.
- Límites: al completar, la fecha real no puede ser futura ni de hace más de 7 días (técnico) o 90 días (admin,
  supervisor, coordinador). Al reprogramar, la nueva fecha va de hoy a 30 días (técnico) o a 366 días (editores).
- Nadie cambia un servicio directo en la tabla: todo cambio de estatus o de responsable pasa por las dos funciones.
  Dar de alta o borrar servicios a mano es solo del admin (alta siempre como "programado", sin responsable, con plan
  y equipo del mismo pilar); la carga del programa anual sigue igual.
- Bitácora: cada cambio de estatus, fecha o responsable y cada borrado queda en la bitácora con quién lo hizo y el
  antes y después (estatus, fechas, responsable y motivo). La carga del programa deja un solo registro, como antes.
- Dónde: Planes → "Resumen" (avance del año y listas por situación), "Semana" (lista por día, selección múltiple, barra de acciones) y franja en el Resumen de Críticos
  e Infraestructura.

### Hojas de ruta y confirmación de planeación (primera fase construida el 2026-12-24; definido el 2026-12-17)

**Idea.** Cada servicio preventivo lleva una hoja de ruta en papel (la rutina de lo que se le hace al equipo en ese
periodo). La evidencia es física y firmada; el registro y el indicador son digitales.

- **Catálogo:** un PDF por tipo de equipo y por periodo (montacargas 3M, montacargas 6M, transpaleta mensual…).
  Es el mismo para todos los equipos de ese tipo y periodo; unas 14 en total. Se arman con los mecánicos y se suben
  a la app; el administrador dice a cuál tipo y periodo corresponde cada una. Falta el formato (viene del usuario).
- **Células:** el plan indica a qué célula pertenece cada equipo; esa célula le da el mantenimiento. Cómo vienen
  (columna del Excel del plan o asignadas en la app) se ve con el plan de mantenimiento que suba el usuario.
- **Imprimir la semana:** desde Preventivos, un clic imprime la hoja de cada servicio de la semana (si hay 4
  montacargas con 3M, salen 4 copias), con los datos del equipo. Se entregan a los técnicos.
- **Confirmación de planeación:** los técnicos ejecutan y firman el papel; la planeadora lo revisa en campo con la
  app y presiona «confirmar». Solo entonces el servicio cuenta como **completado** y entra al indicador.
- **Año:** cada servicio y cada confirmación pertenecen al plan de su año; el plan del año siguiente queda aparte.
- **Rol de planeación:** se encarga de todo lo preventivo: imprimir, revisar y validar los servicios, actualizar el
  plan y **comprar los insumos y servicios del plan del año** (parte con proveedor externo). Los correctivos los
  lleva el supervisor de mantenimiento (y su carga en SAP).
- **Primera fase (2026-12-24): catálogo e impresión de prueba.** La hoja se guarda como **datos** (sistemas, actividades,
  materiales, EPP y el dibujo del equipo en `public/hojas-ruta/`), no como PDF, y se dibuja al imprimir con los datos del
  equipo: nombre, N° SAP (si no tiene, su clave interna del plan), N° de serie, periodo de ejecución, vence, semana ISO y
  un folio `HRMP-000123` consecutivo por empresa. Tablas `hojas_ruta` (una por **tipo de equipo y periodo**: 1M, 2M, 3M,
  6M o 12M; la misma sirve a todos los equipos del tipo y se une al equipo por su categoría y, si hace falta separar, un
  patrón sobre el nombre: «HS» / «HP» en montacargas), `folios_hoja_ruta` y `hojas_ruta_impresas` (qué hoja, equipo y
  fecha tuvo cada folio, y la versión de la hoja). La hoja del periodo mayor ya incluye las tareas de los menores: de
  cada visita se imprime una sola. Pantallas: «Hojas de ruta» (desde Planes) con las hojas por tipo, aviso de equipos sin
  hoja, y para administrador y planeador «Cargar hojas de CDN2» (solo las que faltan, vienen en `lib/hojasRutaInicial.json`,
  23 hojas de 15 tipos) o «Reemplazar con el archivo» (JSON del mismo formato: cada tipo y periodo sustituye al anterior y
  sube su versión). Imprimir: se elige hoja, equipo y fecha; «Imprimir hoja» reserva folio y «de prueba» no gasta folio.
  **Kit LOTO (2026-12-29):** toda hoja que pide desenergizar o poner candado y etiqueta lleva «Kit LOTO» en el EPP obligatorio (hoy, 21 de las 39: no lo llevan louvers, la revisión de racks, las juntas y grietas, la pared de andén ni el inmueble, porque no se energizan, ni montacargas HS, montacargas HP y transpaleta (todas sus frecuencias) y Pallet Runner, donde solo se desconecta la batería).
  **Número del equipo (2026-12-31):** lo que no tiene N° SAP sale en la hoja con su número del plan, solo el número; los prefijos internos
  (`EQ-`, `SRV-`) no se imprimen para que nadie pregunte qué significan. En la base se conservan.
  **Tiempo de ejecución (2026-12-29):** cada servicio se puede hacer desde su fecha de inicio extrema (la programada) y vence según su
  frecuencia: 1M 7 días, 2M 7, 3M 10, 6M 15 y 12M 30. La tabla de Mantto también define 1S (semana en curso), 2S 3 días y 4M 10, que aún
  no tienen hoja. La hoja imprime ese periodo, con las fechas como 20JUN27; Planes sigue marcando atrasado lo de semanas anteriores.
  **Semana completa (2026-12-28):** el resumen de Planes lista los preventivos de la semana (la actual o, si no toca nada, la
  siguiente con servicios; ‹ › para cambiarla) y su botón abre todas las hojas juntas. Sale una por equipo abierto, la del
  periodo mayor; cada una con su folio, que se conserva al reimprimir. Los equipos sin hoja de su tipo y periodo se avisan y no
  se sustituyen por otra. Con las 26 hojas iniciales, el plan 2027 de CDN 2 cubre 1,398 de 1,487 servicios de equipos; faltan
  tableros y transformadores 12M, pallet runner 3M, hidroneumático 3M y racks 6M. El elevador (3M, 6M y 12M) sale de la póliza del
  proveedor y la hoja es para supervisarlo.
  **Revisión mensual de racks (2026-12-30):** primera hoja de periodo 1M, con la rutina del usuario, solo visual: sin medidas ni herramienta; lo dañado se retira o se cambia (estructura, vigas y carga, anclaje y
  protecciones). Se une a los servicios «Revisión e inspección de racks» del plan, que son trabajos de inmueble: esos se imprimen con la
  semana solo si tienen hoja de su tipo; los demás de inmueble siguen sin hoja y sin aviso. Los racks selectivos y de pallet runner (6M)
  llevan la misma rutina.
  **Pallet Runner (2026-12-30):** hoja trimestral (3M) para los 6 AUTOMHA `AUTOSAT-PR-WIFI-ST`, tomada del manual del fabricante: limpieza de
  fotoceldas y láser sin solventes, ruedas con diámetro mínimo de 114 mm y bandas antideslizantes, que solo se revisan (aún no se cambian); los demás cambios se hacen solo si
  aplican (si no, N/A) y citan la ficha del manual.
  **Hidroneumático (2026-12-31):** hoja trimestral (3M) con la lista de 15 puntos del usuario: primero lo que se mide en marcha (arranque,
  paro, ciclado y corriente), luego desenergizado y vacío (membrana, precarga a 2 PSI por debajo del arranque, purga y eléctrico). Las
  lecturas se escriben en la misma actividad.
  **Juntas y grietas de piso (2026-12-30):** hoja anual (12M) para los 48 servicios «juntas y grietas» por pasillo, que hace un proveedor: la
  hoja sirve para supervisarlo y dar el Vo.Bo. (sin herramienta ni materiales propios).
  **Pared de andén (2026-12-30):** hoja anual (12M) para los 98 servicios «Revision y reparacion Anden»: revisar el estado de la pared y
  pintarla. Es aparte del preventivo de andén 2M. La misma rutina sirve al resto del inmueble (oficinas, salas, módulos, áreas, exteriores,
  muros, comedor, taller, baños y vestidores) en 12M, 6M y 1M, con una sola hoja «Inmueble». Las luminarias (6M) llevan la suya: revisar que
  enciendan y su estado, y cambiar las dañadas.
  **Tableros eléctricos y transformadores secos (2026-12-30, 12M):** salen del reporte de servicio del proveedor; él ejecuta y Mantto abre
  los interruptores, pone candado y supervisa. Los tableros de extractores (CCM) llevan su propia hoja, con clemas, fusibles y contactores.
  **Número de material (2026-12-28):** cada material puede llevar su código de SAP (`codigo`) y la hoja lo imprime en la primera columna; la
  herramienta no lleva. Materiales y cantidades según la tabla del usuario por tipo, marca y periodo; un material puede ser de una sola
  marca (`marca`) y solo se imprime en los equipos de ese `fabricante`. Las hojas 3M de HP y transpaleta pasaron a 2M y la de tractor a
  6M, como el plan. Se conservó lo que la rutina usa y la tabla no trae. Pendiente: código del gris Gollum, lista de transpaleta EP en 6M y
  12M, y que las rutinas 6M de HP, HS y transpaleta digan el cambio de aceite hidráulico que su lista ya incluye.
  Falta: ligar el folio al servicio del programa, la confirmación de
  planeación y un editor de actividades en la app (hoy se reemplaza con archivo). Migración `20261224000001` aplicada.
- **Pendientón (recordar al usuario):** compras de insumos y servicios con proveedor para el plan preventivo del
  año: qué incluye cada servicio, qué lleva proveedor, presupuesto y seguimiento. Todavía sin diseñar.
- **Por ahora no:** evidencia en el celular (fotos); el usuario está viendo esa parte.
- Todo esto crea tablas y almacenamiento nuevos: antes de aplicarlo en la base va un diseño corto y el OK expreso.

### Importador único (en Planes, solo admin)

Una sola ventana, **Subir o actualizar plan** (Planes → Opciones, o el botón «Agregar plan»), en tres pasos con indicador: **Subir archivo → Revisar →
Confirmar**. Reemplaza al cargador del programa anual y al "Cargar plan desde Excel", que se repetían. Todos los
caminos llegan a la misma vista previa y a la misma carga (`cargar_programa_anual`).

Dos entradas:

1. **Plantilla Factory** (`lib/plantillaFactory.ts`): el estándar que se vende. Excel plano, una fila por activo y
   frecuencia. Se descarga con los almacenes de la empresa y las frecuencias y categorías en listas desplegables
   (hojas Programa, Listas e Instrucciones; escritor propio en `lib/xlsx.ts`, sin dependencias).

   | Obligatorias | Opcionales |
   |---|---|
   | Almacén, Denominación, Frecuencia (1M…12M, "bimestral", "60 días", "3M-6M") | SAP, Clave, Categoría (si no, se deduce), Próxima fecha o Último servicio, Servicio (nombre del plan), Plan SAP, Tareas |

2. **Formato propio del cliente**:
   - **Tabla plana con otros títulos** (p. ej. "Sitio", "No. SAP", "Cada cuánto"): Factory une lo que reconoce y la
     persona completa el resto una vez; el mapeo queda guardado para la empresa (`tenants.mapeos_importacion`,
     por firma de encabezados) y el mes siguiente ya no se pregunta. Se salta renglones de título arriba.
   - **Formato de matriz conocido** (CABLOMTO-F01 de CAB): traductor dedicado. Para otro cliente con formato de
     matriz propio, el traductor se cobra como implementación (capa 4); los mapeos guardados son configuración (capa 2).

También se recuerda **a qué almacén de Factory va cada almacén del archivo** (incluido "No cargar"). Además el
empate sugiere por palabra ("CULIACAN Mari" → CDE Culiacan). Con varias opciones (AMSA, AGRO) pregunta solo la
primera vez.

**Simulación antes de confirmar.** Al llegar a Confirmar, Factory corre la carga completa en la base y la deshace
(`simular_programa_anual`: subtransacción que mide y revierte). El paso muestra lo que de verdad va a pasar:
equipos nuevos, equipos existentes que cambian (con antes → después de nombre, categoría y almacén), planes y
asignaciones nuevas, equipos que no vienen en el archivo y cómo queda la agenda (vencidos, próximos 30 días,
después). Si la carga fallaría, lo dice ahí y no deja cargar. La primera simulación real (2026-10-29) encontró dos
errores que habrían tirado la carga completa: consecutivos repetidos (Móviles y Críticos numeran por almacén) y una
fecha "31 SEP" en Inmueble.

Reglas que salieron de esa simulación:
- El consecutivo de los activos sin SAP es su clave (INF-784) **solo si no se repite en el archivo**. Si se repite,
  el archivo numera por almacén y esos activos se reconocen al recargar por almacén y nombre. Una clave repetida
  se conserva en su primera aparición.
- Una fecha con día imposible ("31 SEP 26") se toma como fin de mes.

Permisos: crea y actualiza equipos, así que solo el administrador. Los demás editores siguen creando planes y
asignándolos desde la pantalla. La carga de equipos con ficha técnica (serie, modelo, proveedor) sigue en Equipos, y
la de almacenes en Configuración.

#### Actualizar un plan ya cargado (2026-12-28)
Se vuelve a subir el archivo; **nunca se elimina el plan viejo** (borrarlo se llevaría sus servicios hechos). La función
`private.actualizar_pendientes` (migración `20261228000002`) deja lo pendiente igual que el archivo:
- **No se toca:** lo completado, lo no realizado, lo que está en ejecución ni lo vencido (actualizar no borra atrasos).
- **Lo pendiente de hoy en adelante** se mueve a la fecha nueva y conserva a su responsable, se quita o se agrega. Un
  servicio reprogramado en la app se respeta si su fecha original sigue en el archivo.
- **Alcance:** solo las plantas, categorías y años que trae el archivo. Subir montacargas no toca andenes; subir 2027 no
  toca lo pendiente de 2026.
- **Equipos que no vienen:** salen del programa si se deja marcada la casilla de la vista previa; el equipo no se borra.
- Un servicio ya hecho cuyo día cambió en el archivo (hasta media frecuencia) no se vuelve a programar. Las fechas ya
  pasadas no se agregan si ya había programa, para no crear vencidos.
- La frecuencia y las tareas del plan toman las del archivo; las tareas escritas a mano no se cambian por la nota de
  códigos SAP.
- La vista previa simula todo antes de guardar y cada servicio movido o quitado queda en la bitácora.

#### Equipos e inmueble: un plan, dos archivos (2026-12-28)
CAB lleva el plan en dos archivos porque así los imprime: uno de equipos y otro de inmueble. Se suben los dos, uno tras
otro y en cualquier orden; como no comparten categorías, actualizar uno no toca al otro.
- **Los trabajos de inmueble no son equipos.** Son las categorías de áreas y actividades (oficinas, baños, muros, pintura,
  limpieza, servicios generales…), en `lib/inmueble.ts` y `private.es_inmueble`. Se programan, asignan y cierran igual,
  pero no salen en Equipos, etiquetas ni Registro, ni cuentan en disponibilidad, indicadores o «equipos sin plan».
- Andenes, louvers, clima, bombas y tableros **sí son equipos**, aunque estén fijos a la nave.
- Planes, Calendario y Semana tienen el filtro «Plan» (Completo, Equipos, Inmueble) y hay un Excel de cada parte. En
  Semana filtra la lista; las cifras de cumplimiento siguen siendo del plan completo.
- El importador los separa en los tres pasos: equipos y trabajos de inmueble se leen, comparan y confirman con cifras aparte, y la
  lista se filtra por parte.
- Son distintos de las «Áreas sin equipo» (`areas_falla`): aquellas son el lugar de una falla; estos, trabajos del plan.
- Migración `20261228000003`, aplicada el 2026-12-28. Probado en una base local con el plan 2027 de CDN 2: 452 equipos y 255 trabajos.

#### Página de Planes: resumen por año (2026-12-28)
La página se sentía saturada: formularios, importador, descargas y tablas a la vez. Ahora contesta primero «cómo vamos».
- **Resumen** (vista principal): plan del año con avance, cumplimiento a la fecha y servicios de la semana; una barra con
  cinco situaciones que suman el total, y cada una abre su lista con las mismas acciones de Semana.
  - Hecho · En ejecución · **Atrasado** (sin empezar y de una semana anterior) · **Pendiente** (de esta semana en
    adelante) · **Con detalle** (reprogramado a futuro o no realizado). La regla vive solo en `v_programa.situacion`.
  - El año es el del plan original: reprogramar a enero no saca un servicio del plan del año anterior.
- **Quién lo hace:** nosotros y proveedor, cada uno con cuántos servicios lleva y su cumplimiento. Sale de la célula del
  CABLOMTO (A, B y C son parejas propias; **E es externo**) o de la columna «Ejecuta» de la plantilla, y se guarda en
  `equipos.mantto_externo`. Un archivo sin ese dato no cambia lo que ya estaba. Plan 2027 de CDN 2: 106 de 2,328 servicios.
- **Otros años:** el anterior queda como tarjeta que abre su resumen. Si falta el plan del año sale «Agregar plan»; de
  octubre en adelante se ofrece el del año siguiente.
- **Opciones** junta lo que antes estaba regado: subir plan, servicio a mano, asignar equipos, los dos Excel y Hojas de
  ruta. Las tres primeras abren una ventana. El catálogo queda plegado al final, en «Servicios y frecuencias».
- Migración `20261228000004` (`resumen_planes`), aplicada el 2026-12-28. Probada en una base local con el plan 2027 de CDN 2.

### Programa anual CABLOMTO-F01 (traductor)

`lib/planAnual.ts` lee el Excel del programa anual (una fila por activo: almacén, número SAP, denominación,
plan por frecuencia 1M…12M, lanzamientos y horas por servicio) y lo convierte en:

- **Activos con categoría** (andén, louver, extractor, inyector, racks, oficinas, muros y pisos, áreas…),
  deducida de la denominación y revisable.
- **Planes propuestos**, uno por categoría y frecuencia, conservando los códigos de plan de SAP.
- **Fichas de almacén**: andenes ("Andén CDNQ 12"), pasillos ("racks/juntas y grietas pasillo 05") y zonas.
  Validado con CDN 5: 57 andenes y 35 pasillos, igual que su plano.
- **Problemas** a limpiar: consecutivos internos en lugar de número SAP, SAP repetidos, activos sin
  frecuencia y fichas incompletas.

Primer archivo (Infraestructura, 2026): 2,679 activos en 15 almacenes; 999 con consecutivo interno en vez de
SAP (CDN 1, 2, 3 y 5); faltan pasillos en 10 almacenes.

Segundo archivo (Servicios Críticos, 2026): mismo formato con variaciones que el lector ya tolera (todo corrido una
columna y una columna extra "MERCADO"). 948 activos en 49 sitios; 26 sitios (CPH y MDTEC) no existen en Factory y
se marcan "No cargar" (o se crean antes como almacenes). Categorías propias: climatización, refrigeración,
compresor, ósmosis, cárcamo e instalación eléctrica. No trae andenes ni pasillos, así que no toca las fichas.

Tercer archivo (Móviles, 2026): misma plantilla con otras variaciones, ya toleradas: la columna de almacén no
tiene título, los almacenes traen texto extra ("TORREON Mari") y una fecha puede juntar frecuencias
("06 MAY 26 3M-6M"). 1,141 activos en 24 almacenes y 21 planes; categorías de móviles: montacargas, transpaleta,
patineta, batería, cargador, cambiador de baterías, diablo, restregadora y plataforma o apilador. Las demás hojas
(programa semanal de órdenes) también se pueden subir como tabla plana.

**Estándar mínimo del programa anual** (lo que el lector necesita; el orden de columnas puede variar):

| Obligatorio | Opcional |
|---|---|
| Una fila de encabezados con **N°** y **DENOMINACIÓN** | Hoja llamada `CABLOMTO-F01-I41` (si no, se toma la primera que se reconozca) |
| **Almacén**: columna ALMACEN a la izquierda (en esa fila o arriba; sin título se toma la columna con texto) **o** un solo almacén en el encabezado (`ALMACÉN: CDN2`) | **LANZAMIENTOS** y **TIEMPO POR FRECUENCIA (H)** |
| Bloque **PLAN DE MANTENIMIENTO** con la fila de frecuencias **1M · 2M · 3M · 4M · 6M · 12M** | Calendario a la derecha de **NÚMERO DE SEMANA** con celdas `DD MMM AA 4M` |
| Una fila por activo | Columnas extra (célula, mercado…): se ignoran |

Cuarto archivo (Móviles CDN 2, programa 2027, 2026-12-10): el almacén viene una sola vez en el encabezado
(`ALMACÉN: CDN2`) y el lector lo toma; las filas que empiezan con `*` (notas al pie) se ignoran. 707 activos (452
equipos y 255 servicios), 39 planes y 2,328 fechas, que coinciden semana por semana con la fila de totales del
archivo. Reglas que decidió el cliente y el lector aplica:
- **Sin código de plan en SAP:** la frecuencia sale de los lanzamientos o, si no, de lo que dicen sus fechas
  (58 activos, todos anuales el 1 de diciembre); quedan como aviso "frecuencia inferida" para revisar.
- **Una fecha con varias frecuencias** (`2M-6M-12M`) es **una sola visita** y cuenta para la mayor.
- **Todo lo que es equipo se dibuja** (render): además de las categorías de móviles, Pallet Runner, Tractor de arrastre,
  Intercambiador de tarimas, Elevador e Hidroneumático. Lo que es revisión o reparación de muros, pisos, oficinas o
  andenes es servicio de inmueble y no se dibuja.
- `LI160` se lee como `LI 160` (como ya está en la base). Un SAP que cambia de almacén en el archivo es un traslado
  y se aplica (SAP 22840, de CDN 3 a CDN 2).

**Carga** (`cargar_programa_anual`, migración `20261028000003`): todo en una transacción, con los permisos del
admin que la hace, y repetible sin duplicar.

- Equipos: se reconocen por SAP, por su clave (la de la plantilla, p. ej. `MC-04`, o el consecutivo con el prefijo
  del pilar: `INF-123`, `CRI-…`, `MOV-…`) o por nombre dentro del almacén. Si ya existen se actualizan nombre,
  categoría y almacén; se guarda `equipos.categoria`. Un SAP que ya usa otro pilar se carga sin SAP.
- Planes: uno por categoría y frecuencia (los que ya existen no se tocan); las tareas guardan los códigos SAP.
- Asignaciones: la fecha de asignación se calcula para que el **próximo servicio caiga en la fecha del
  programa**; si ya pasaron todas las fechas del año, la última se toma como hecha. Sin fechas, desde hoy.
  Las asignaciones que ya existían conservan su avance.
- Fichas: `almacenes.ficha` (andenes, pasillos, zonas, techo, fuente y fecha), mezclada con lo que ya tuviera.
- Bitácora: un solo registro con el resumen ("Carga del programa anual"), no uno por equipo.
- Medido: 2,700 activos en menos de 1 s.

## 7. Visualización 3D

- **Núcleo (todos los planes):** vista 2D (tarjetas, indicadores, listas). Funciona para cualquier equipo.
- **Módulo 3D (plan superior):** modelos genéricos por categoría hechos en código. Un equipo sin modelo se
  ve como ficha de color con su estado, nunca vacío.
- **Servicio a medida (cobro aparte):** modelos del cliente (generados con IA desde fotos o hechos por un
  modelador): su nave y sus equipos reales.

Presupuesto de rendimiento del módulo 3D (equipo de oficina con gráficos integrados):

| Medida | Meta |
|---|---|
| Cuadros por segundo | 60 con movimiento; 0 trabajo de GPU en reposo |
| Llamadas de dibujo | ≤ 150 en la vista general, ≤ 400 en un almacén |
| Entrar a un almacén | < 300 ms |
| Memoria de GPU | < 150 MB |
| Celular | Sin 3D: vista 2D |

**Reglas de lectura (2026-10-30, con el programa de Inmueble de CAB):**
- Un número que sigue la serie 1, 2, 3… del archivo es consecutivo, aunque tenga 4 dígitos (`serieConsecutiva`: el
  número más alto con al menos el 90 % de 1…n presente). En Inmueble la serie llega a 2127 y los SAP son de 5 dígitos;
  en Móviles (tope 158) y Críticos (tope 92) los SAP de 4 dígitos quedan fuera de la serie.
- Andenes con número romano en medio ("Anden MTY II 01") cuentan para la ficha.
- Fechas con errores de captura: "0CT", "25MAY", "OCT26", "264M", "18 MOV", "EN".
- **El original basta (2026-10-31).** El archivo CABLOMTO se sube tal cual; no hace falta la plantilla Factory ni el planeador
  para cargarlo. El año del programa sale de "AÑO:" (o del año más frecuente); una fecha con año mal capturado que cae en
  la semana de su columna se corrige sola (Inmueble: 51) y se avisa; las que no se pueden corregir no se cargan. Avisos
  por nivel (error, aviso, info) con la lista de renglones: planes sin fechas o con frecuencia cruzada, fechas que no
  cuadran con su frecuencia, almacenes sin mantenimiento de racks por pasillo (la nave sale sin pasillos).
- **Ficha manual (2026-10-31).** Andenes, pasillos y "andenes en dos lados" se capturan en la revisión del importador o
  en Configuración → Almacenes (solo admin); quedan en `ficha.manual` y un programa posterior no los pisa
  (migración 20261031000003).
- **Equipo o servicio (2026-10-31).** Un equipo se nombra EQUIPO ALMACÉN NÚMERO ("Andén SMO 01"). Una fila que empieza
  con la actividad (revisión, reparación, inspección, resane, pintura, limpieza, balizamiento…; `SERVICIO`) es un
  servicio aparte (también lo que pertenece a un área: "Mobiliario oficinas 01", "Baños oficinas", instalaciones,
  luminarias): no se junta con el equipo que nombra, no cuenta para la ficha ni se dibuja (categoría pintura,
  limpieza o "Servicios generales"), y si no trae SAP su clave hace de número (INF-11). Un **equipo** sin SAP se carga
  con su consecutivo y queda "Falta alta SAP" en Equipos hasta que se capture.
- La plantilla Factory todavía admite varias actividades con la misma frecuencia en un equipo (filas con el mismo
  equipo y otro Servicio), pero el planeador ya no fusiona servicios del archivo con sus equipos.

### Distribución real desde el plano (2026-10-31)

El planeador saca de cada plano de AutoCAD (mejor DXF que PDF: trae metros, capas y nombres) la nave, los andenes en
su muro, los bloques de racks y las zonas, y deja `D:\Cargas\Planos\<almacén>.distribucion.json`. El admin la carga en
Configuración → Almacenes → "Distribución del plano" (vista previa antes de guardar); queda compacta en
`almacenes.ficha.distribucion` (`lib/distribucion.ts`) y los andenes que operan pasan a ser dato manual.
- Con distribución, la nave del Resumen sale a su medida: el muro con más andenes queda al norte de la escena; andén de
  carga con niveladora y tráiler, rampa como losa amarilla hacia afuera, andén que no opera como cortina gris cerrada;
  racks instanciados con su largo y orientación; zonas como losas (oficinas, baños y comedor como bloques bajos).
- Lo que el plano no trae (equipos, estado, cargadores, techo) sigue con las reglas de la plantilla, sobre la nave real.
- Piloto: Monterrey 1 (DXF, 9 min), Monterrey 2 y CDN 2 (PDF y luego DXF, ~9 min cada uno). Para los demás: DWG o DXF
  con la planta de racks dibujada, una sola planta por archivo y el andén con número y estado.

### Plantilla de nave (en el Resumen; motor en `components/planta/Nave.tsx`, pruebas en `/prueba-planta`)

**Cómo se arma cada almacén (sin código por almacén).** Al entrar a un almacén en el Resumen se ve su nave armada con
una ficha y su flota real. La ficha se toma en este orden:
1. `almacenes.ficha` (capturada o cargada con el programa de Inmueble), si existe.
2. Derivada de los equipos registrados del almacén (`fichaDesdeEquipos`): andenes ("Andén…"), pasillos ("racks pasillo N"),
   zonas y techo, con las mismas reglas del importador.
3. Estimada por el tamaño de la flota (proporción de CDN 5, mínimo 6 andenes y 4 pasillos, solo taller) mientras el almacén
   solo tenga montacargas. Se vuelve exacta sola al cargar Inmueble y Críticos.

Adentro va la flota real: tipo según el modelo y color de estado (verde opera, ámbar renta, rojo en Mantto en el taller).
La escena dibuja a pedido: con 10 s sin actividad se detiene (0 trabajo de GPU en reposo); con "reducir movimiento" no anima.
Medición en desarrollo (GTX 1660 Ti, 1440×900): CDN 5 de 2,720 a 157 llamadas de dibujo, 144 fps, entrada de 184–394 ms.
Reglas (2026-10-30): el taller crece hasta que quepan todos los equipos en Mantto; con más de 40 andenes van en los dos
lados; el tipo de cada montacargas sale de su categoría y, si no la tiene, del modelo (RR5… es reach); en la planta de
Móviles los equipos de Críticos se ven neutros (su estado va en la planta de Críticos). Tamaño estimado: proporción de CDN 5.
Pendiente: confirmar en un equipo con gráficos integrados, memoria en pantallas de alta densidad, comedor y techo sin pieza.

#### Prototipo original

Cada almacén se dibuja desde una **ficha** corta, no desde un plano hecho a mano:

- **Ficha:** andenes (cantidad y si van en uno o dos lados), pasillos de racks y qué zonas existen (taller,
  carga de baterías, refacciones, soldadura, oficinas, baños, ósmosis, cárcamo, subestación, tarimas).
  Sale de las ubicaciones técnicas de SAP (contando `AND###`, `PAS###` y viendo qué zonas hay, como
  `TL5-CL05-ALMELE-PAS012`) o de un formulario en la configuración del almacén.
- **Estructura** (piso, muros, racks, andenes, zonas): siempre presente, como contexto.
- **Activos** (montacargas, cargadores, ósmosis, cárcamo, tableros, compresores, minisplits, puertas de
  andén): salen de los equipos registrados con su **categoría** y su **ubicación**; nada se cuenta a mano.
- **Vista por pilar:** cada pilar resalta sus activos con color de estado y deja lo demás en gris neutro.
  A qué pilar va cada categoría es configuración de la empresa (en CAB: ósmosis → Críticos, andenes y
  racks → Inmuebles). Una empresa sin pilares ve todo en una sola vista.
- **Marcas en pantalla:** lo importante del pilar y todo lo que está en falla lleva una etiqueta de tamaño
  fijo, para encontrarlo en naves de 300 m.
- **Movimiento:** los equipos de pasillo van y vienen por su pasillo; los de embarque circulan en un
  circuito cerrado en el mismo sentido, así nunca se enciman.

Medición del prototipo (modo desarrollo, 1440 × 860): CDN 5 (288 × 122 m, 57 andenes, 35 pasillos,
66 montacargas, 53 activos) a 110–138 fps con 196–301 llamadas de dibujo y 25–28 mil triángulos.

### Lenguaje visual común

El Resumen de Móviles y la barra lateral marcan el estilo de toda la app; las demás páginas usan las mismas piezas
(`components/ui.tsx`), así que un cambio ahí cambia todas:
- **Título** de 34 px (28 en celular) con subtítulo gris de 15 px; filtros y acciones a la derecha, en la misma fila.
- **Filtros en píldora** con la etiqueta dentro ("Almacén · Todos"), 40 px de alto.
- **Selector de vista o periodo** (`Segmentado`): pista blanca y la opción elegida en negro, igual que el periodo del Resumen.
- **Tarjetas** de radio 22 px (el de la barra lateral) y 20 px de relleno; la cifra principal mide 32 px en todas (`.cifra`).
- **Indicadores** sin icono en caja: icono gris pequeño junto a la etiqueta.
- **Un solo color de acción principal**: azul ("Registrar", "Crear plan", "Liberar equipo").
- **Escala cerrada**: letra de 10, 11, 12, 13, 14, 15, 17, 20, 22, 28, 34 y 38 px; radios de 10, 12, 14, 18, 22 y 24 px; colores solo
  con tokens. La revisa `npm run revisar` y un hook antes de cada edición de un agente (ver `CLAUDE.md`).
- El vidrio queda solo para lo que flota sobre la planta 3D; en las páginas planas las tarjetas son blancas y opacas.
- **La barra lateral está en toda la app de trabajo**: Historial, Configuración y Usuarios muestran la del último pilar
  abierto (cookie `pilar`; si no hay, el primero que la persona puede ver). Solo "Elige tu pilar" va sin barra.

### Proceso de órdenes correctivas (borrador, 2026-12-10)

Decisiones del usuario:
- **Quién decide en el diagnóstico** si se hace al momento o se cotiza (SolPed): el **supervisor**. El técnico diagnostica y el supervisor define qué se hace.
- **Etapa de compra: solo un selector, no un flujo.** Factory no obliga ni valida pasos; la persona elige en qué etapa va
  la orden y la actualiza. Etapas (desde el 2026-12-17): Cotización (la inicial) · En proceso de SolPed · SolPed colocada
  (con su número) · En proceso de OC · OC colocada (con su número) · En proceso de entrega · Entregada; con la refacción
  entregada se procede a reparar. Las liberaciones por monto (coordinación, gerente, dirección, SolPed manual; arriba de
  $150,000) dejaron de ser etapas; el aviso del monto sigue en la pantalla de compra.
- **SAP:** hoy no hay conexión; más adelante sí conviene. Por ahora, captura manual.
- **Compras no entra a Factory:** recibe un correo que manda Factory al emitirse la SolPed. No se le piden datos ni acciones aquí.
- **Se pueden saltar pasos:** a veces se ejecuta primero y la refacción o compra se regulariza después. No debe ser lo normal, pero el sistema lo permite y lo deja anotado.

Ruta:
1. **Recepción:** falla por QR o formulario; las preguntas del árbol calculan la prioridad y su tiempo límite.
2. **Diagnóstico** (técnico/supervisor): ¿se resuelve al momento?
3. **Rama A, al momento:** ejecución con personal propio (con o sin refacción de almacén), pruebas y cierre.
4. **Rama B, requiere compra o proveedor:** cotización, SolPed (número de SAP; correo a Compras), orden de compra (número y fecha
   comprometida), ejecución del servicio o llegada de la refacción, pruebas.
5. **Finalización:** cierre con validación del solicitante, tiempo de paro y costo real.

Estados nuevos por agregar a los actuales (pendiente, asignada, en proceso, cerrada, cancelada): en diagnóstico, en cotización,
con SolPed, con orden de compra, esperando refacción o proveedor, en ejecución, en pruebas.

**Pendiente de definir con el usuario:** niveles y nombres de prioridad, las 4 o 5 preguntas del árbol, tiempos límite por nivel,
criticidad por equipo (dato que hoy no existe), y quién recibe y quién cierra en cada planta. Después, robustecer el plan de
mantenimiento (frecuencias por calendario/horas/kilometraje, tareas y checklists por tipo de activo, órdenes preventivas
automáticas, cumplimiento contra plan).

### Andenes con subequipos y acciones por hacer (2026-12-23, escrito; migración sin aplicar)

- El andén es **un solo equipo con un solo QR**. Dentro lleva sus componentes (tabla `subequipos`): cortina metálica, cortina de aire, gancho de retención y rampa niveladora. Cada componente trae su SAP, serie, marca y modelo, y un estado: instalado, dañado o **no lo tiene**.
- Los demás equipos (montacargas, cargadores, louvers, clima…) siguen sueltos, cada uno con su QR; los louvers se registran solo para ver el preventivo.
- Al registrar una falla en un andén se marcan los componentes que fallaron (hasta 4, tabla `orden_subequipos`, opcional); una orden puede cubrir varios. Desde el QR del andén también se reporta la falla de un componente y se cambia su estado.
- Un componente dañado o faltante abre solo una **acción por hacer** (`acciones_pendientes`): valorar lo dañado, cotizar lo que falta; luego comprar, reparar o refacción. Una abierta por componente y tipo. Al resolver una compra, reparación o refacción el componente vuelve a quedar instalado.
- **Quién ve y lleva las acciones:** administrador, supervisor, coordinador y planeador (pantalla `/acciones`, `puedeAcciones`). Los técnicos marcan el estado del componente pero no ven la lista.
- Un andén con una orden abierta queda detenido completo (una orden abierta por equipo); si hace falta atender dos componentes a la vez habrá que revisarlo.
- Migración `20261223000001_andenes_subequipos_y_acciones.sql`. Aplicada el 2026-12-24 con el OK del usuario. Cargados en CDN 2: 77 andenes (un equipo cada uno) con 308 subequipos (empatados por el código del nombre; la serie repetida entre cortinas metálicas y rampas queda vacía), más 306 equipos sueltos (montacargas, cargadores, climatización, louvers, extractores, etc.); 420 equipos en total en CDN 2. El gancho del andén 215 llegó dañado y tiene su acción «valorar».

### Fallas de área, sin equipo (2026-12-28)
- Una orden es de **un equipo o de un área** de la planta (Oficinas, Comedor y cocineta, Mesa de control…), nunca de los dos. En Registro, el selector «Un equipo / Un área de la planta» cambia el segundo campo.
- El **catálogo de áreas es de la empresa** (`areas_falla`, como causas y sistemas) y la planta la lleva la orden; el admin agrega áreas en Configuración › «Áreas sin equipo». Son **áreas generales** (13 sembradas: oficinas, salas de juntas, sanitarios y vestidores, comedor, mesa de control y despacho, sistemas y SITE, archivo e insumos, taller, lobby y módulos, muros y exteriores, luminarias, pisos y juntas, racks); la oficina o sala exacta se escribe en la descripción.
- Un área **no se detiene**: no cambia estatus ni cuenta en paro, y puede tener varias órdenes abiertas. Los sistemas ofrecidos son los de infraestructura (obra civil, eléctrico, iluminación, hidrosanitario, climatización, cierres).
- En las listas y la vista de órdenes, el área ocupa el lugar del nombre del equipo (`nombre_equipo`); `id_area` y `nombre_area` las distinguen.
- Migración `20261228000001_fallas_de_area.sql`: simulada con rollback (varias abiertas en la misma área, rechaza equipo+área, sin destino y área sin planta) y aplicada el 2026-12-28 con el OK del usuario; sembró las 13 áreas y las 42 órdenes existentes siguen en la vista. El selector no aparece si la empresa no tiene áreas.
- Pendiente: indicadores por área (hoy cuentan solo equipos), sembrar áreas al crear una empresa nueva.

## 8. Planes de suscripción (borrador)

| Plan | Incluye |
|---|---|
| Básico | Núcleo en 2D, hasta N equipos y usuarios |
| Profesional | + alcance por almacén, planes de mantenimiento, análisis completo |
| Empresarial | + módulo 3D, integraciones, coberturas, soporte |
| A la medida | Gemelo digital, instancia dedicada, desarrollos específicos |

## 9. Bitácora de decisiones

| Fecha | Decisión |
|---|---|
| 2026-10-27 | Altas en cascada; el coordinador conserva invitar supervisores y técnicos |
| 2026-10-27 | En celular no hay 3D: registro y métricas en 2D |
| 2026-10-28 | Alcance por almacén con interruptor por empresa (apagado por omisión) |
| 2026-10-28 | El gerente no opera: consulta y gestiona personas |
| 2026-10-28 | Traslado de equipo: la orden abierta la termina el almacén de origen |
| 2026-10-28 | Metas por empresa; por almacén como módulo opcional |
| 2026-10-28 | Pilares pasarán a áreas opcionales; ubicaciones y categorías en el núcleo |
| 2026-10-28 | 3D: genéricos por categoría como módulo; modelos reales como servicio a medida |
| 2026-10-28 | Plantilla de nave: cada almacén se arma desde su ficha (SAP o formulario), no se dibuja a mano |
| 2026-10-28 | Vista por pilar: el almacén es el mismo edificio; cada pilar resalta sus activos y lo demás queda neutro |
| 2026-10-28 | Ubicaciones técnicas de SAP como modelo de ubicaciones del producto (sitio → centro → zona → ubicación) |
| 2026-10-28 | El programa anual (CABLOMTO-F01) es la fuente de activos, planes y fichas de Infraestructura y Críticos; primero vista previa |
| 2026-10-28 | "AGRO" del programa anual = AGRO INSUMOS; las cuadrillas (célula A/B/C/E) ya no se validan |
| 2026-10-28 | Categoría de equipo y ficha de almacén en la base; carga del programa anual en una transacción, solo admin |
| 2026-10-28 | Las fechas pasadas del programa anual se consideran hechas; el próximo servicio sigue el calendario del archivo |
| 2026-10-28 | Críticos: los 26 sitios CPH y MDTEC no se cargan por ahora (no existen como almacenes en Factory) |
| 2026-10-29 | Importador único en 3 pasos: plantilla Factory como estándar; formatos propios por mapeo guardado (tabla) o traductor (matriz) |
| 2026-10-29 | Se recuerdan por empresa las columnas de cada formato y el almacén elegido para cada almacén del archivo |
| 2026-10-29 | El importador es solo del admin (crea equipos); el "Cargar plan desde Excel" de editores se retira |
| 2026-10-29 | Confirmar muestra una simulación real de la carga (se corre y se deshace); si fallaría, no deja cargar |
| 2026-10-29 | El consecutivo solo es clave si es único en el archivo (Móviles y Críticos numeran por almacén) |
| 2026-10-29 | Todas las páginas toman el estilo del Resumen y la barra lateral: título 34 px, filtros en píldora, selector negro, cifras de 32 px, acción principal azul |
| 2026-10-29 | Historial, Configuración y Usuarios conservan la barra lateral del último pilar abierto |
| 2026-10-30 | Equipo de agentes (diseño, planta 3D, datos, seguridad, pruebas) con reglas en `CLAUDE.md` y revisión automática de estilo y migraciones; ningún agente escribe en la base hasta tener una base de pruebas |
| 2026-10-30 | Hallazgos automáticos, fase 1: seis reglas con mínimo de evidencia y una acción, en Resumen y Planes; reemplazan la sugerencia única de Planes |
| 2026-10-30 | Movimiento y celular según las skills de Emil Kowalski: entrada de página de 200 ms, menús que crecen desde su botón, campos de 16 px en pantallas táctiles, toque inmediato y altura `dvh` |
| 2026-10-30 | Plantilla de nave para todos los almacenes: ficha capturada → derivada de sus equipos → estimada por flota; flota real adentro; escena a pedido |
| 2026-10-30 | Plantilla 3D: taller que crece con los equipos en Mantto, andenes en dos lados con más de 40, tipo por categoría y luego modelo, Críticos neutros en Móviles |
| 2026-10-30 | Agente planeador y reglas del importador: consecutivos de 4 dígitos, andenes con número romano, fechas mal escritas y varias actividades con la misma frecuencia por equipo |
| 2026-10-31 | Equipo y servicio son filas distintas: "Resane y pintura andén CDNF 03" no es un servicio del andén CDNF 3; los servicios usan su clave como SAP y sin render; los equipos sin SAP quedan por dar de alta |
| 2026-10-31 | Lo que pertenece a un área (mobiliario, baños, instalaciones, luminarias) es servicio; louvers y cortinas sin SAP son equipos por dar de alta |
| 2026-10-31 | Programa semanal de preventivos: cada fecha del programa es un servicio con responsable y estatus (programado, asignado, en ejecución, completado, reprogramado, no realizado); cumplimiento contra la fecha original |
| 2026-10-31 | Programa semanal, ajustes de seguridad y rendimiento: completar con fecha de hasta 7 días atrás (técnico) o 90 (editores), reprogramar hasta 30 días (técnico) o 366 (editores), alta y borrado directos solo del admin, bitácora de cada cambio y vencidos sin límite de año |
| 2026-10-31 | El importador lee el original CABLOMTO sin plantilla: corrige el año mal capturado, avisa por nivel con renglones; la ficha de nave capturada a mano manda sobre el programa |
| 2026-10-31 | Una visita de frecuencia mayor cubre a la menor al revisar el calendario (3 trimestrales + 1 anual = 4 visitas); si el archivo marca "3M-12M" el mismo día, se cargan los dos servicios tal como vienen |
| 2026-10-31 | La nave del 3D sale del plano real (DXF/PDF de AutoCAD) cuando el almacén tiene distribución; se carga en Configuración y se guarda en almacenes.ficha |
| 2026-11-04 | El importador valida los equipos del archivo contra los de Factory antes de cargar (mismo empate que la carga: SAP, clave, nombre en el almacén): coinciden, con diferencias, nuevos, posibles duplicados, repetidos, dados de baja, SAP de otro pilar y los de Factory que el archivo no trae. Solo lee |
| 2026-11-04 | AS/RS, CDN 4, AMSA Texcoco, PISA Global y Edificio R van fuera del programa de Móviles: sus equipos siguen vigentes, con su historial de órdenes y sin plan preventivo. El programa de Móviles cubre 1,196 equipos |
| 2026-11-04 | Se deshizo la carga del programa de Móviles del 3 nov (respaldo en private.respaldo_moviles_20261104_*): quedan los 717 equipos con su historial y se vuelve a cargar con el validador. El historial se liga al plan por el equipo: el plan lo encuentra por SAP; un equipo con órdenes nunca se borra. El validador muestra las órdenes de cada equipo y avisa si el plan crearía uno nuevo parecido a uno con historial |
| 2026-12-03 | Se eliminan los pilares: la empresa agrega sus plantas (los almacenes actuales) y todo cuelga de la planta. CDN 4 y CDN 6 se borran con sus equipos y órdenes. Habrá opciones de admin para eliminar una planta y para vaciar sus equipos y recargarlos |
| 2026-12-03 | Migración eliminar_planta aplicada (resumen_planta, eliminar_planta, vaciar_planta). CDN 4 y CDN 6 eliminadas con 97 equipos y 196 órdenes; respaldo en private.respaldo_cdn46_20261203. Quedan 44 almacenes, 543 equipos y 490 órdenes |
| 2026-12-03 | Edificio R y AS/RS eliminadas (respaldos en private.respaldo_edificior_20261203 y private.respaldo_asrs_20261203). El inicio abre directo el Resumen general, sin pilares a la vista; el pilar sigue como dato interno (los 540 equipos y 487 órdenes eran de Móviles) hasta migrar la base. Quedan 42 almacenes, 512 equipos y 382 órdenes |
| 2026-12-04 | Sin pilares en el código y la base ya está en el paso 1; interfaz con una sola paleta (azul de acción, verde, rojo y ámbar de estados); a la ubicación de los equipos se le llama planta y la palabra almacén queda para las refacciones; plan para QR, avisos, fotos y almacén de refacciones. Los módulos nuevos se construyen sin publicarlos a los usuarios hasta nuevo aviso |
| 2026-12-04 | Aplicadas en la base el paso 3 de quitar el pilar (sin columnas, vistas ni funciones con pilar; folios OT desde 692) y la fase 1 del almacén de refacciones (una bodega por planta, materiales, movimientos inmutables, rol almacenista, cargas por Excel con simulación). Eliminar usuario quedó dentro del paso 3. El módulo de refacciones sigue sin publicarse a los usuarios |
| 2026-12-04 | Factory Warehouse: el almacén de refacciones será un producto aparte dentro del mismo sistema (mismo código, base e inicio de sesión), activable por empresa con módulos (`mantenimiento` y `almacen`) para vender Factory, Warehouse o los dos; el selector Operación \| Almacén solo aparece si la empresa tiene ambos. Su diseño copia la app de Power Apps "Panel Administrativo de Inventario Multi-Almacén" (Dashboard, Inventario, Transacciones con Entrada/Salida/Devolución, Indicadores, Alertas críticas y Accesos). Se queda la Devolución; **Préstamos entre almacenes se quita**. Los datos viven en listas de SharePoint y se migran por Excel. Las tarjetas, desplegable, buscador y ventanas de esa app se llevan también a Factory como piezas compartidas |
| 2026-12-07 | QR de equipos: código corto único por equipo (migración `equipos_codigo_qr`, 457 asignados), pantalla `/e/<código>` con registro de falla precargado, hoja de etiquetas por planta y descarga SVG. Resumen de Almacén por tarjetas, acceso de dos niveles y verde único documentados arriba |
| 2026-12-08 | Inventario global: catálogo único de materiales con mínimo, máximo, ubicación y clasificación por planta (migración `materiales_por_planta`) y carga inicial desde Global_Inventoryx y Kardex para CDN 1 a 3, con simulación previa |
| 2026-12-08 | Carga de inventario con plantilla de Excel de Factory (hojas Inventario, Movimientos, Plantas, Instrucciones) como vía estándar para clientes; los CSV Global y Kardex siguen como alterna |
| 2026-12-08 | QR de refacciones: etiqueta con QR, clave, descripción, unidad, ubicación y planta (`/almacen/etiquetas`); al escanear, `/almacen/m/<id>` con existencia por planta y Entrada/Salida con el material ya elegido. El almacenista entra a Almacén aunque el módulo siga en prueba |
| 2026-12-08 | Menú en celular con el cambio Operación / Almacén arriba de las secciones; Etiquetas QR en el menú de Almacén; desde el QR también Devolución y Editar material; las listas no abren el teclado solas en pantallas táctiles |
| 2026-12-08 | Fluidez de Almacén: esqueleto inmediato al tocar cualquier vínculo (`almacen/loading.tsx`), catálogos y materiales leídos una sola vez por petición (antes 2 a 3 veces) y el historial de Transacciones llega aparte, así Entrada, Salida y Devolución no esperan a los 200 movimientos |
| 2026-12-09 | Fase 1 de la revisión con agentes: el formulario de movimiento muestra la existencia de la planta, cantidad con − y + desde 1, avisa antes de guardar si una salida no alcanza, oculta el equipo cuando hay orden, propone a quien captura como quien recibe una entrada y confirma "quedan X" al guardar; tarjeta **Conteo** (se captura lo contado y la diferencia queda como ajuste con nota "Conteo físico"), también desde el QR; botones de la ventana fijos al pie. Menú sin repeticiones: Registro sale del menú (queda la acción azul, que en celular va primero en la tira), sin "Inicio" repetido y sin el segundo Registrar falla del Resumen. Una sola acción azul en Equipos, Configuración y el detalle de orden. Toques de 40 px en el segmentado y el Resumen. QR en tramos (la hoja de etiquetas pesa menos) |
| 2026-12-09 | Acceso por planta (pendiente de OK): los 3 técnicos y el almacenista son de CDN 2. Hoy `tenants.alcance_por_almacen` está apagado en CAB y todos ven las 41 plantas; falta la pantalla de asignación en Usuarios, cargar sus plantas y encender el alcance con migración |
| 2026-12-09 | Equipos sin formulario fijo: tocar un equipo abre su ventana (Datos / Cambiar planta, con "Dar de baja…" al pie y confirmación en línea; Etiqueta QR y Ver órdenes arriba). "Nuevo equipo" es la acción azul; en el alta, un SAP o serie que ya existe abre ese equipo. Búsqueda y filtros en píldora (Planta, Propiedad, Estatus) responden al escribir y viajan en la dirección; "por dar de alta en SAP" es filtro rápido. Las casillas solo aparecen con "Seleccionar", con barra al pie que dice de qué plantas salen los elegidos. Las cargas de Excel pasan a Equipos › Importar. El traslado sigue permitido con orden abierta (regla de §5: la termina la planta de origen); la ventana avisa que conviene liberarla. Las ventanas salen como hoja inferior en celular y un toque fuera ya no borra lo capturado |
| 2026-12-09 | Revisión de diseño de pantallas de edición (agente): pendientes Usuarios (fila → ventana, "Agregar persona" como acción azul), Configuración (plantas en filas compactas con buscador y ventana por planta; diagnóstico solo si falla), Planes (una sola acción azul, lista y edición de planes, confirmar "Quitar plan"), Órdenes (detalle como hoja en celular con `?orden=`), importadores con controles de 40 px y barra de selección y avisos con Deshacer como piezas comunes |
| 2026-12-09 | Acceso por planta aplicado en CAB: cada quien ve solo sus plantas y el admin todas (opción A). Rolando Royer pasa a administrador; los 3 técnicos ven solo CDN 2. Usuarios › Plantas para asignarlas. La bitácora del Historial queda solo para admin y gerente hasta tener su regla en la base |
| 2026-12-09 | Refacciones ligadas al equipo: toda salida dice para qué equipo es (o su orden, que trae el equipo); lo que no es de un equipo se marca a propósito como "Uso general de la planta". Gasto por equipo (salidas menos devoluciones al costo del movimiento) en Almacén › Indicadores (90 días, top 15) y en la ventana de cada equipo (12 meses). Las 711 salidas cargadas antes no traen equipo y cuentan como "sin equipo" |
| 2026-12-09 | Etiquetas QR en impresora térmica (Zebra): formato Hoja carta, 101 × 76, 101 × 51 u otra medida; una etiqueta por página del tamaño del rollo, sin páginas en blanco; cada computadora recuerda su formato. Bitácora por planta: migración escrita y simulada, pendiente de OK para aplicarla |
| 2026-12-09 | Bitácora por planta aplicada en la base: cada quien ve en Historial › Movimientos solo lo de sus plantas; los cambios de personas, solo admin y gerente |
| 2026-12-09 | Fotos en órdenes: pendiente de revisar. Propuesta: reducirlas en el celular (~200 KB, 1280 px), máximo 3 por orden, miniaturas en listas, en Storage y no en la base, archivar las de más de 2 años; elegir entre Supabase Storage (plan del proyecto) y Cloudflare R2 |
| 2026-12-09 | Factory instalable en el teléfono (PWA, fase 1): iPhone y Android con el mismo código, sin tienda de apps. Manifiesto con íconos y atajos (Registrar falla, Órdenes); service worker que sin señal muestra una página "Sin conexión" y no guarda datos de la empresa en el teléfono (son teléfonos personales); aviso fijo al perder la señal; invitación a instalar en teléfonos ("Ahora no" la guarda) y guía paso a paso por plataforma, también en el menú de la cuenta ("Instalar en el teléfono"). Fase 2: leer sin señal (órdenes, equipos y refacciones de su planta); fase 3: capturar sin señal con cola que se envía al volver la red (requiere base de pruebas) |
| 2026-12-09 | Indicadores del almacén rehechos como control de inventario: periodo con comparación, gasto, compras, valor, rotación, cobertura, bajo mínimo, dinero parado, compras contra gasto por mes, gasto por categoría, para qué se usó, Pareto de materiales, gasto por equipo, día de más gasto, por reponer con cantidad sugerida. Sale "Stock contra críticos" |
| 2026-12-09 | Etiquetas QR: tocar una etiqueta abre una ventana para imprimir solo esa, con copias y formato; sale una por etiqueta del rollo. El QR de hoja carta se ajusta al ancho y no se corta |
| 2026-12-09 | Primera prueba con usuarios simulados (coordinador, supervisor y mecánico, solo lectura): Resumen explica sus cifras (Disponibilidad es el promedio del periodo y «Operando hoy» la foto de ahora; MTTR dice de cuántos cierres sale; «Fallas» aclara que las órdenes abiertas son de antes) y la orden dice el siguiente paso, con «Asignar» azul si falta asignar y «Cancelar orden» en lugar de «Cancelar». Quedan pendientes los demás hallazgos (registro más corto, filtros sin «Aplicar», Cerradas con más periodo, ficha de material con otra planta) y probar con una base de pruebas y cuentas por rol |

| 2026-12-09 | Registrar falla más corto: a la vista solo Planta, Equipo, Descripción, Prioridad (y Solicitante en Mantto); fecha, folio del formato, causa probable y quién recibe van en «Más datos · opcional» (se abre solo si hay error en ellos); la hora se pone en el navegador y se quita el error de hidratación. Los filtros ya se aplicaban al elegir; la búsqueda de Órdenes y Cerradas ahora también aplica sola medio segundo después de escribir. Cerradas abre en «Todo el periodo» en vez de 30 días (mostraba 0). Pendientes: ficha del material con otra planta, menú y chips cortados en celular, orden por urgencia en la lista |

| 2026-12-09 | Semáforo de indicadores con una sola regla (`lib/semaforo.ts`) para Resumen e Indicadores: Disponibilidad Bien si llega a la meta, Atención hasta 3 puntos abajo, Mal más abajo; MTTR Bien dentro de la meta, Atención hasta 1.5 veces, Mal más; MTBF Bien con la meta, Atención desde 75 %, Mal menos; sin meta o sin datos no se juzga y dice dónde definirla. Cada indicador muestra la palabra y la distancia a la meta. Antes Indicadores usaba 10 puntos de margen y el Resumen no distinguía Atención. Análisis previo: los números salen bien de las fórmulas; lo que distorsiona es el historial importado (corte hasta el 15 oct, 34 abiertas viejas, MTTR con paros de meses, sin fechas de inicio) |
| 2026-12-10 | Destino de la salida de almacén más allá del equipo: además de equipo u orden, una salida puede ir a Equipo de protección personal, Insumos de limpieza, Mantenimiento de inmueble, Oficina y papelería, Instalaciones o Uso general de la planta (columna `destino`, lista en `DESTINOS_SALIDA`). Los destinos salen primero en el desplegable "Equipo o destino". "Para qué se usó" en Almacén › Indicadores muestra cada destino con gasto. Los equipos que aún no tienen plan cargado (Pallet Runner) aparecerán cuando se cargue su plan. Pendiente: aplicar la migración `20261210000001_destino_de_salida.sql` (con OK del usuario) antes de publicar |
| 2026-12-10 | El destino de una salida lo manda el material, no el formulario: cada material trae un **rubro** (Refacción de equipo, EPP, Limpieza, Mantenimiento de inmueble, Oficina y papelería) que edita el almacenista en la ficha, y opcionalmente el fabricante al que aplica. Una refacción de equipo pide el equipo (solo los del fabricante, más "Sin equipo (taller)"); EPP, limpieza, inmueble y oficina no piden equipo y su gasto sale por rubro en "Para qué se usó". Los materiales de Equipos Móviles, Limpieza y EPP arrancan con su rubro; Inmuebles, Servicios Críticos y Dorsal quedan sin clasificar hasta que el almacenista los revise, y después se retira la categoría de texto. Sustituye a la lista de destinos del formulario del mismo día. Pendiente: aplicar `20261210000002_rubro_del_material.sql` (con OK) y columna de rubro en la carga de Excel |
| 2026-12-10 | Proceso de órdenes correctivas (borrador): decide el técnico/supervisor; autorización por SolPed manual en SAP; Factory registra número de SolPed y orden de compra; Compras solo recibe correo; se permite saltar pasos y dejarlo anotado |
| 2026-12-10 | Seguimiento del preventivo en campo: iniciar y terminar desde el QR del equipo; un mantenimiento lo hacen de 2 a 4 personas y cualquiera de ellas lo cierra anotando a las demás (el técnico debe estar entre ellas); horas por persona de inicio a fin (`v_programa_horas`); alerta "Hoy toca" en el Resumen. Migración `20261210000003` escrita y probada con rollback, sin aplicar. Simulación del programa CDN2 2027 (707 activos: 451 equipos y 256 servicios; 670 nuevos y 37 existentes por SAP; 35 planes; 2,386 fechas del 6 de enero al 1 de diciembre de 2027): el importador no lee el archivo original porque el almacén viene solo en el encabezado, y 58 activos no traen frecuencia |
| 2026-12-10 | Programa CDN2 2027 se lee tal cual viene: almacén del encabezado, filas con asterisco ignoradas, frecuencia tomada de lanzamientos o fechas cuando no hay código de plan, y una fecha con varias frecuencias cuenta como una sola visita (la mayor); categorías nuevas con render (Pallet Runner, Tractor, Intercambiador de tarimas, Elevador, Hidroneumático); `LI160` pasa a `LI 160` |
| 2026-12-11 | Etapa de compra de las órdenes aplicada en la base (migraciones `etapa_de_compra_orden` y `etapa_de_compra_corrige_historial`): selector libre, números de SolPed y orden de compra, historial de etapas y tiempos de entrega por orden y por planta; solo admin, supervisor y coordinador la cambian. Falta la pantalla |
| 2026-12-11 | Aplicada la migración `20261210000003` (servicio en campo): inicio y fin del servicio, equipo de 2 a 4 personas, horas por persona y vista `v_programa` con inicio y fin; el QR ya muestra Iniciar y Terminar. Pendiente: cargar el programa CDN2 2027 con el importador y probar el flujo con un solo servicio |
| 2026-12-11 | Pantalla de la etapa de compra en Órdenes: botón Compra (admin, supervisor, coordinador) con selector de etapa, números de SolPed y orden de compra, monto, entrega comprometida y regularización; la etapa y los números se ven en la tarjeta y el detalle de la orden |
| 2026-12-11 | La ficha del material suma **Tipo de equipo** (clave de categoría: Andén, Montacargas…, la misma de `equipos.categoria`) y **Componente** (rampa niveladora, gancho de retención, cortina de aire…), ambos opcionales. La salida ofrece solo los equipos de ese tipo y fabricante (si ninguno coincide, todos); el mantenimiento de un andén es uno solo y el componente permite repartir el gasto de refacciones dentro de él. Migración `20261211000003` aplicada. Pendiente: reporte de gasto por componente en Indicadores; el filtro por tipo se nota cuando el plan CDN2 ponga la categoría a los equipos |
| 2026-12-11 | Fecha del movimiento de refacciones: una entrada, salida o devolución se captura con la fecha en que ocurrió, de hoy a 30 días atrás y nunca futura, igual para todos los roles (el almacenista lo controla); un ajuste o conteo siempre es de hoy. Se guarda la fecha del movimiento y, aparte, cuándo se capturó (`capturado_en`); la existencia no depende de la fecha. Migración `20261211000004` aplicada |
| 2026-12-11 | Selector de fecha propio (`components/CampoFecha.tsx`) en lugar del calendario nativo del navegador, que salía cuadrado y no se puede estilizar: botón como los demás campos y tarjeta flotante redondeada con el mes (navegación por mes, hoy resaltado, días fuera de rango apagados, atajo "Hoy", teclado con flechas, RePág y AvPág, Esc). Reemplaza los cuatro campos de fecha: fecha del movimiento, entrega comprometida de la orden, completar o reprogramar en Planes y último servicio al asignar un plan |
| 2026-12-12 | QR de equipos para placas y rótulos: descarga en PNG (300 a 4000 px, 2000 por omisión) con fondo blanco o **transparente**, y en SVG con o sin fondo, desde la ventana de cada etiqueta en Equipos › Etiquetas QR (`/e/<código>/qr?formato=png&fondo=transparente&px=2000`). Siempre módulos negros con corrección de errores alta; sin fondo, sobre material oscuro hay que ponerle un fondo claro |
| 2026-12-12 | Materiales: (1) si se cambia la ubicación en la ficha, las plantas que tenían una propia (`materiales_bodega`, que manda en Existencias) la toman también, y se alinea cuando solo una planta tiene ubicación propia; (2) el **administrador** puede cambiar la clave (SKU) de un material que ya existe, desde su ficha (`cambiarClaveMaterial`); el historial y las existencias se conservan porque se ligan por id; el almacenista sigue sin poder |
| 2026-12-12 | Formato térmico de 3 × 1 in (76 × 25 mm) para la Zebra de almacén: es el que se propone en las etiquetas de refacciones; el margen y el QR se ajustan al alto de la etiqueta. Falta probar la impresión real cuando se conecte la impresora (la vista previa del navegador no la sustituye) |
| 2026-12-12 | Primera prueba real en la Zebra con rollo de 3 × 1 in: imprime bien; el QR y el texto quedaban pegados al borde izquierdo y la letra era chica. Para rollos de menos de 35 mm de alto: margen izquierdo de 4 mm, letra de 2.4 mm, QR del alto de la etiqueta y descripción a 2 renglones. Pendiente confirmar con una segunda prueba impresa |
| 2026-12-12 | Impresión directa en Zebra con **Zebra Browser Print** (programa gratuito de Zebra en cada computadora): en las etiquetas de equipos y de refacciones la app detecta las impresoras, deja elegir impresora y resolución (203 o 300 dpi, se recuerdan por computadora) y manda la etiqueta en ZPL con la medida del rollo (QR nativo de la impresora y textos acomodados al alto), sin pasar por el cuadro de impresión del navegador. Botón **Imprimir en Zebra**; el de navegador queda como respaldo. Se habla con la dirección local (`localhost:9100`), no sale nada a internet. Pendiente la primera prueba real con la Zebra |
| 2026-12-12 | Impresión por el navegador en la Zebra sin tocar los márgenes del cuadro de impresión: el formato térmico tiene dos ajustes, **Izquierda mm** y **Arriba mm**, que corren la etiqueta dentro de la hoja del driver (en 3 × 1 in vienen en 12 y 1, lo que funcionó en la prueba); se recuerdan por computadora. En el cuadro de impresión los márgenes van en «Ninguno» |
| 2026-12-12 | **Anular movimiento** de refacciones capturado por error, solo administrador (el almacenista no): botón en Transacciones con motivo obligatorio; no se borra nada: se crea el movimiento contrario (ajuste ligado con `id_anula`) y el original queda marcado «Anulado» con fecha y motivo. La existencia vuelve a lo que era y los indicadores y el gasto por equipo dejan fuera ambos. No se anula lo ya anulado, una anulación, la existencia inicial ni algo cuyo material ya salió (la existencia quedaría negativa). Migración `20261212000001` aplicada |
| 2026-12-12 | Salida de un material **sin clasificar** ya no exige equipo (sale como uso general): solo una refacción con rubro «Refacción de equipo» lo pide. Antes bloqueaba la salida de guantes porque ningún material tenía rubro. Para que el gasto quede en EPP, limpieza, etc., se le pone rubro en la ficha del material |
| 2026-12-15 | **Escanear QR dentro del registro de falla**: botón «Escanear QR del equipo» que abre la cámara trasera en la app, lee la etiqueta (dirección `/e/<código>` o el código solo) y elige la planta y el equipo; si el QR no es de un equipo visible o el equipo ya está detenido, lo dice y se elige a mano. Usa el lector del navegador (BarcodeDetector) y, donde no exista (Safari, Firefox), la librería **jsQR** (npm, Apache-2.0, sin dependencias); todo ocurre en el teléfono. Requiere https y permiso de cámara. Pendiente probar con una cámara y una placa reales |
| 2026-12-15 | **Ciclo de la falla con el QR**: llega el equipo → se escanea (en Registrar falla, con el botón de la cámara, o con la cámara del teléfono) → se registra la falla y el equipo queda detenido; al volver a escanearlo, la página del equipo muestra su **orden abierta** con **Iniciar atención** y **Liberar equipo** (qué falló, por qué, fecha y hora de cierre y trabajo realizado, los mismos datos de siempre), y al cerrar queda libre para otra falla. Solo admin, supervisor y técnico atienden; los demás la ven. Si en Registrar falla se lee un equipo ya detenido, avisa y lleva a esa orden. Pendiente probar con equipo real |
| 2026-12-15 | La etiqueta QR del equipo suma la **serie** (nombre, planta, SAP, serie y código), en pantalla, en la impresión por navegador y en la directa a la Zebra; si el equipo no tiene serie, no sale ese renglón |
| 2026-12-16 | Limpieza de equipos por decisión del usuario: solo quedan los 35 de CDN 2 de su lista (SAP, descripción, serie, modelo, fabricante, tipo). Se borraron 423 equipos y 311 órdenes; copia en `private.respaldo_*_20261216`. La ficha de equipo se reducirá a SAP, descripción, serie, modelo, fabricante, planta y propio/renta |
| 2026-12-16 | Ficha de equipo reducida (alta, edición e importador): descripción, SAP, serie, modelo, fabricante, planta y propio/renta; sin proveedor ni clave interna (los datos ya guardados no se borran). El fabricante se guarda sin razón social (Co., LTD.) y el tipo de equipo se deduce de la descripción, para ligar refacciones |
| 2026-12-17 | **Registrar falla con el folio del formato**: cada falla se registra con el formato de papel «Solicitud de Trabajo» (CABLOMTO-F01-I31); su folio (por ejemplo «3101 L») ahora es obligatorio, va a la vista en el bloque Falla (ya no en «Más datos») y es el folio de la orden (`folio_ticket`), sin repetir y en mayúsculas; ya no se asigna el consecutivo OT automático al registrar. Sin migración. Pendiente: probar el flujo con una cuenta de prueba (no hay base de pruebas) |
| 2026-12-17 | **Sistema de la falla al registrar**: el catálogo de componentes pasa a 14 sistemas (Eléctrico, Control y sensores, Hidráulico, Neumático, Motriz y transmisión, Elevación, Energía y baterías, Rodado y frenos, Estructura y soldadura, Cierres y puertas, Climatización y ventilación, Hidrosanitario y bombeo, Obra civil y mobiliario, Iluminación) más «Otro», según el manual de clasificación. En Registrar falla (Mantto) el selector Sistema es obligatorio y muestra primero los sistemas del tipo de equipo (`lib/sistemas.ts`); Operaciones no lo ve y se confirma al cerrar. Migración `sistemas_de_falla`: renombra los componentes existentes (sin perder órdenes), agrega Neumático y Estructura y soldadura y desactiva Frenos, Tracción / transmisión y Respaldo de energía |
| 2026-12-17 | **Etapas de compra nuevas** (migración `etapas_de_compra_nuevas`; no había órdenes con etapa): Cotización (etapa inicial) → En proceso de SolPed → SolPed colocada (pide número de SolPed) → En proceso de OC → OC colocada (pide número de OC) → En proceso de entrega → Entregada; con la refacción entregada se procede a reparar. Siguen siendo un selector libre y se quitan las liberaciones (coordinación, gerente, dirección, SolPed manual). Tiempos por orden y por planta: SolPed = primera vez en SolPed colocada, OC = primera vez en OC colocada, entrega = fecha real |
| 2026-12-17 | **Navegación del celular rehecha** (referencia: la barra inferior de una app de viajes): la tira de botones con scroll se reemplaza por una barra flotante al pie con Inicio, Órdenes (con el contador de abiertas), el botón + de Registrar falla al centro, Preventivos (Planes) y Módulos. «Módulos» abre una hoja que sube desde abajo con una lista sobria (íconos de línea fina de un solo color, `components/IconoLinea.tsx`; nombre, una línea de apoyo donde la hay, divisores y el contador de órdenes abiertas) de todas las secciones (Equipos, Análisis de falla, Indicadores, Cerradas…), General (Historial, Configuración, Usuarios) y el cambio Operación / Almacén. En Almacén van Dashboard, Inventario, Transacciones y Alertas. La barra se esconde mientras se escribe en un campo, deja margen para la barra del sistema y en la pantalla de registro el + se vuelve neutro (ahí la acción azul es «Registrar»). El aviso de instalar la app queda arriba de la barra. En el Resumen del celular ya no hay botón ancho «Registrar falla» (lo cubre el + de la barra) y «Plantas con equipos en Mantto» pasa debajo de los indicadores y se oculta cuando hay una planta elegida; el Resumen del celular lleva una tarjeta «Órdenes abiertas» con el total y los estatus (Pendiente, Asignada, En proceso), cada uno abre Órdenes ya filtrado por ese estatus. Escritorio no cambia. Pendiente: Inicio nuevo (equipos, indicadores, órdenes abiertas por estatus, hallazgos) y Preventivos como lista de la semana con tarjetas por día |
| 2026-12-17 | **Preventivos en el celular**: la pestaña «Preventivos» de la barra inferior abre Planes → Semana (lo que toca esta semana, no el catálogo de planes). La vista se titula «Preventivos de la semana»; en celular muestra tres cifras (completados, pendientes y vencidos) y la lista por día, con los filtros de planta, responsable y estatus que ya tenía; los indicadores de cumplimiento y los desgloses quedan para pantallas grandes. Sin servicios en la semana, la lista sale vacía. Pendiente: hojas de ruta (subir el PDF terminado para imprimirlo desde ahí; falta definir cómo se organizan) |
| 2026-12-17 | **Hojas de ruta y confirmación de planeación definidas** (sin construir): PDF por tipo de equipo y periodo, impresión de la semana con los datos del equipo, evidencia física firmada y botón de confirmación de la planeadora que da el servicio por completado; el rol de planeación también compra los insumos y servicios del plan anual (pendiente grande, sin diseñar). Detalle en §6, «Hojas de ruta y confirmación de planeación» |
| 2026-12-19 | Etiquetas QR de equipos: buscador que filtra al escribir (nombre, SAP, serie o código); la hoja y la Zebra imprimen solo lo que se ve |
| 2026-12-19 | Etiquetas de refacciones: la ventana de impresión de cada etiqueta muestra cuántas piezas hay ahora en la planta, solo como guía de cuántas imprimir; no sale en la etiqueta |
| 2026-12-19 | Existencias ordenadas por código de material de menor a mayor, como número (2 antes que 10; números antes que letras) |
| 2026-12-19 | Existencias: columna SKU primero, con orden ascendente/descendente al tocar el encabezado; se dibujan 300 filas por fluidez y un botón agrega 300 más (la búsqueda siempre corre sobre todo el inventario) |
| 2026-12-21 | **Avisos nativos en el celular** (notificaciones push de la app instalada, sin tienda): pantalla **Avisos** en el menú de la cuenta para activarlos en cada dispositivo (permiso del teléfono, aviso de prueba y desactivar) y elegir cuáles recibir. Primeros avisos: **orden asignada a ti**, **orden cerrada** (a quien reportó y a supervisores) y **material bajo su mínimo** (admin y almacenista, solo al cruzarlo). La base decide los destinatarios (`destinatarios_push`) y deja fuera a quien causó el aviso; el servidor manda con claves VAPID (`VAPID_PRIVATE_KEY` solo en el servidor; `NEXT_PUBLIC_VAPID_PUBLIC_KEY` pública), con la librería `web-push` (npm). iPhone solo con la app instalada en la pantalla de inicio (iOS 16.4+). Migración `20261221000001` escrita y probada con rollback. Pendiente: «Preventivos de hoy» cada mañana (necesita un trabajo programado y la llave de servicio) y avisos de equipo detenido por muchas horas |
| 2026-12-21 | **Rol Planeador**: da seguimiento al plan preventivo y a su cierre y lleva las etapas de compra de insumos y servicios (puede avanzar la compra de cualquier orden abierta de sus plantas; la compra ligada al plan sigue sin diseñar). Ve el almacén solo en consulta; no asigna, no cierra órdenes, no mueve refacciones ni da de alta usuarios (solo el administrador lo otorga). Ve las plantas que se le asignen o todas si se le marca. Migraciones `20261221000002` y `20261221000003` aplicadas. El plan preventivo aún está vacío en producción |
| 2026-12-21 | **Planeador carga y asigna el plan**: puede cargar el Excel del plan (simular, validar y cargar) y asignar los servicios del programa a técnicos; editar planes y asignaciones, sin borrar. Sus escrituras en equipos, fichas de planta y fechas del programa solo valen dentro de una carga masiva (`private.en_carga_masiva()`); fuera de ella no crea ni edita equipos. Migración `20261221000004` aplicada. Sin probar con un usuario planeador real (no hay cuentas de prueba) |
| 2026-12-24 | **Hojas de ruta, primera fase**: catálogo por tipo de equipo y periodo con las 23 hojas de CDN2, pantalla «Hojas de ruta», impresión de prueba con los datos del equipo y folio consecutivo por empresa. Migración `20261224000001` aplicada. Falta imprimir la semana, ligar folio y servicio, y la confirmación de planeación. Detalle en §6, «Hojas de ruta y confirmación de planeación» |
| 2026-12-21 | **Validación de planeación en Cerradas**: planeación (y el administrador) valida las órdenes cerradas; queda quién y cuándo en `validaciones_orden` (tabla aparte, sin tocar la orden cerrada ni su vista). Columna Planeación y filtro Todas / Por validar / Validadas. Solo cerradas, no canceladas. El administrador puede quitar una validación. Migración `20261221000005` aplicada; sin probar con un planeador real |
| 2026-12-23 | Andén = un equipo con QR y subequipos (cortina metálica, cortina de aire, gancho, rampa) con estado instalado/dañado/no lo tiene; las órdenes señalan el componente; lo dañado o faltante abre una acción por hacer que ven solo planeación, supervisión, coordinación y admin; louvers y demás equipos siguen sueltos | 
| 2026-12-24 | Etiquetas de refacciones: la ventana de cada etiqueta deja **registrar el conteo físico** («¿Cuántas contaste?» → «Ajustar inventario») como un ajuste de inventario con nota «Conteo físico al etiquetar», sin abrir otra pestaña; las copias quedan en lo contado. Se quitó Zebra Browser Print de la interfaz (y `ZebraImprimir`, `lib/zebra.ts`, `lib/zpl.ts`); el ajuste de izquierda/arriba y la impresión por navegador siguen igual |
| 2026-12-24 | Migración de andenes aplicada y carga de CDN 2: 77 andenes con 308 subequipos y 306 equipos sueltos (420 en CDN 2) |
| 2026-12-28 | **Actualizar el plan**: volver a subir el archivo reemplaza solo lo pendiente de hoy en adelante; lo hecho, en ejecución y vencido se queda. Detalle en §6, «Actualizar un plan ya cargado». Migración `20261228000002` aplicada el 2026-12-28 con el OK del usuario |
| 2026-12-28 | **Equipos por tipo**: la vista principal de Equipos muestra una tarjeta por tipo (montacargas, louver, andén…) con su total, los que están en Mantto, los que faltan en SAP y la planta; tocar una tarjeta abre la lista de ese tipo, con «← Todos los tipos» para volver. Hay filtro «Tipo» y el tipo viaja en la dirección (`?tipo=`). Buscar pasa directo a la lista. Los louvers 100 a 120 de CDN 2 se renombraron (el nombre se había cortado a «10», «11» y «12») |
| 2026-12-24 | Técnicos múltiples por orden (varios técnicos con el mismo tiempo), tiempo normal o extra al cerrar y no se cierra una orden sin haberla iniciado; migración `20261221000006` aplicada |
| 2026-12-28 | **Fallas de área**: una orden puede ser de un área (Oficinas, Comedor, Despacho, Mesa de control…) en lugar de un equipo; catálogo `areas_falla` editable por el admin; el área no se detiene. Migración `20261228000001` aplicada el 2026-12-28 |
| 2026-12-28 | **Racks selectivos y de pallet runner son inmueble**: aunque traen SAP, el importador los lee como estructura (inmueble), no como equipos. Solo esos dos tipos de rack; «Racks pasillo» sigue siendo servicio |
| 2026-12-30 | **Quiénes participaron, en lista**: al liberar un equipo o concluir una solicitud, las personas se eligen de una lista desplegable con buscador y quedan como etiquetas que se quitan (máximo 6), en lugar de una casilla por persona. La lista ofrece solo a quienes trabajan en la planta de la orden (asignadas en Usuarios › Plantas, o administradores y «todos los almacenes»); «Incluir a personas de otras plantas» las amplía, y si nadie está asignado se muestran todas. Sin migración |
| 2026-12-28 | **Inmueble no es equipo**: el plan se sube en dos archivos (equipos e inmueble) y los trabajos de inmueble se programan sin contar como equipos; filtro «Plan» y un Excel por parte. Migración `20261228000003` aplicada el 2026-12-28 con el OK del usuario |
| 2026-12-28 | **Planes, página nueva**: resumen por año con avance, situaciones que se abren, desglose nosotros/proveedor y plan anterior; las acciones pasan al menú Opciones y a ventanas. Detalle en §6. Migración `20261228000004` aplicada el 2026-12-28 con el OK del usuario |
| 2026-12-28 | **La semana en Planes**: el resumen lista los preventivos que tocan en la semana y un botón imprime todas sus hojas de ruta con folio. Detalle en §6, «Hojas de ruta». Sin migración |
| 2026-12-28 | **Materiales de las hojas de ruta**: número de material, cantidades por marca del equipo y periodos alineados al plan (HP y transpaleta 2M, tractor 6M). Sin migración |
| 2026-12-29 | **Tiempo de ejecución por frecuencia** en la hoja de ruta: vence 7, 10, 15 o 30 días después del inicio (2M, 3M, 6M, 12M), ya no a fin de mes. Sin migración |
| 2026-12-30 | **Hoja de ruta mensual de racks**: periodo 1M (7 días para ejecutar) y hojas para trabajos de inmueble que la tengan. Migración `20261230000001` aplicada el 2026-12-30 con el OK del usuario. Detalle en §6, «Hojas de ruta» |
| 2026-12-30 | **Hoja de ruta de juntas y grietas de piso** (12M), con proveedor, para supervisar y liberar el servicio. Sin migración |
| 2026-12-30 | **Hojas de ruta de pared de andén** (12M) **e inmueble** (12M, 6M y 1M): revisión del estado y pintura. Sin migración |
