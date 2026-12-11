"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { hoyMx } from "@/lib/planes";

type Props = {
  /** Para formularios: se envía en un input oculto con este nombre (AAAA-MM-DD). */
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (v: string) => void;
  /** Primera y última fecha elegibles (AAAA-MM-DD). */
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  describedBy?: string;
  placeholder?: string;
  /** Alto de 44 px en lugar de 48 para barras y filas compactas. */
  compacto?: boolean;
  className?: string;
};

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS = ["L", "M", "M", "J", "V", "S", "D"];
const DIAS_LARGO = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const DIA_MS = 86_400_000;

const p2 = (n: number) => String(n).padStart(2, "0");
const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const iso = (y: number, m: number, d: number) => `${y}-${p2(m + 1)}-${p2(d)}`;
const sumaDias = (f: string, n: number) => new Date(ms(f) + n * DIA_MS).toISOString().slice(0, 10);
const ES_ISO = /^\d{4}-\d{2}-\d{2}$/;
const mesDe = (f: string) => ({ y: Number(f.slice(0, 4)), m: Number(f.slice(5, 7)) - 1 });
function sumaMeses(f: string, n: number) {
  const { y, m } = mesDe(f);
  const t = y * 12 + m + n;
  const ny = Math.floor(t / 12), nm = t % 12;
  return iso(ny, nm, Math.min(Number(f.slice(8, 10)), new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate()));
}
const largo = (f: string) => new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(ms(f))).replace(".", "");

/**
 * Selector de fecha propio (reemplaza al calendario nativo del navegador, que no se puede estilizar): botón con el
 * mismo aspecto que los campos y, al abrir, una tarjeta flotante redondeada con el mes. Teclado: flechas mueven el día,
 * RePág y AvPág el mes, Enter elige y Esc cierra. Las fechas fuera de min y max no se pueden elegir.
 */
export function CampoFecha({ name, value, defaultValue, onChange, min, max, required, disabled, id, describedBy, placeholder = "Elige una fecha", compacto, className = "" }: Props) {
  const propio = useId();
  const idBoton = id ?? `fecha-${propio}`;
  const hoy = useMemo(hoyMx, []);
  const [interno, setInterno] = useState(defaultValue ?? "");
  const actual = value ?? interno;
  const valida = ES_ISO.test(actual) ? actual : "";
  const [abierto, setAbierto] = useState(false);
  const [foco, setFoco] = useState(hoy);
  const [enfocar, setEnfocar] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const rejilla = useRef<HTMLDivElement>(null);

  const dentro = (f: string) => (!min || f >= min) && (!max || f <= max);
  const ajustar = (f: string) => (min && f < min ? min : max && f > max ? max : f);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false); };
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, [abierto]);

  // Tras mover el foco con el teclado (o al abrir con él), el botón de ese día recibe el foco real.
  useEffect(() => {
    if (abierto && enfocar) rejilla.current?.querySelector<HTMLElement>(`[data-f="${foco}"]`)?.focus();
  }, [abierto, enfocar, foco]);

  function abrir() {
    if (disabled) return;
    setFoco(ajustar(valida || hoy));
    setEnfocar(!window.matchMedia("(pointer: coarse)").matches);
    setAbierto(true);
  }
  function elegir(f: string) {
    if (!dentro(f)) return;
    if (value === undefined) setInterno(f);
    onChange?.(f);
    setAbierto(false);
    boton.current?.focus();
  }
  function mover(f: string) {
    if (!dentro(f)) return;
    setEnfocar(true);
    setFoco(f);
  }
  function teclas(e: React.KeyboardEvent) {
    if (!abierto) {
      if (["ArrowDown", "ArrowUp"].includes(e.key)) { e.preventDefault(); abrir(); }
      return;
    }
    const pasos: Record<string, () => string> = {
      ArrowLeft: () => sumaDias(foco, -1), ArrowRight: () => sumaDias(foco, 1),
      ArrowUp: () => sumaDias(foco, -7), ArrowDown: () => sumaDias(foco, 7),
      PageUp: () => sumaMeses(foco, -1), PageDown: () => sumaMeses(foco, 1),
    };
    if (pasos[e.key]) { e.preventDefault(); mover(pasos[e.key]()); }
    else if (e.key === "Escape") { e.preventDefault(); setAbierto(false); boton.current?.focus(); }
    else if (e.key === "Tab") setAbierto(false);
  }

  // Seis semanas de lunes a domingo del mes que se ve (el foco decide el mes).
  const { y, m } = mesDe(foco);
  const celdas = useMemo(() => {
    const primero = new Date(Date.UTC(y, m, 1));
    const atras = (primero.getUTCDay() + 6) % 7;
    const inicio = sumaDias(iso(y, m, 1), -atras);
    return Array.from({ length: 42 }, (_, i) => sumaDias(inicio, i));
  }, [y, m]);
  const mesAnterior = sumaMeses(iso(y, m, 1), -1), mesSiguiente = sumaMeses(iso(y, m, 1), 1);
  const hayAnterior = !min || sumaDias(iso(y, m, 1), -1) >= min;
  const haySiguiente = !max || sumaDias(mesSiguiente, 0) <= max;
  const irMes = (f: string) => { setEnfocar(false); setFoco(ajustar(f)); };

  return (
    <div ref={caja} className={`relative block w-full ${className}`} onKeyDown={teclas}>
      {name && <input type="hidden" name={name} value={valida} />}
      {required && (
        <input tabIndex={-1} aria-hidden="true" required value={valida} onChange={() => {}}
          className="pointer-events-none absolute bottom-0 left-4 h-px w-px opacity-0"
          onInvalid={(e) => { e.preventDefault(); boton.current?.focus(); }} />
      )}
      <button
        ref={boton} id={idBoton} type="button" disabled={disabled}
        aria-haspopup="dialog" aria-expanded={abierto} aria-describedby={describedBy}
        onClick={(e) => { e.preventDefault(); if (abierto) setAbierto(false); else abrir(); }}
        className={`flex w-full cursor-pointer items-center gap-2.5 border bg-campo text-left text-tinta outline-none transition-[border-color,box-shadow] duration-150
          ${compacto ? "min-h-11 rounded-[14px] px-3.5 text-[15px]" : "min-h-12 rounded-[14px] px-4 text-[17px]"}
          ${abierto ? "border-azul ring-4 ring-azul/15" : "border-borde-campo hover:border-borde-hover"}
          focus-visible:border-azul focus-visible:ring-4 focus-visible:ring-azul/20 disabled:cursor-not-allowed disabled:bg-papel disabled:text-suave`}
      >
        <span className={`min-w-0 flex-1 truncate ${valida ? "font-medium" : "text-placeholder"}`}>{valida ? largo(valida) : placeholder}</span>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" className="shrink-0 text-tinta/80" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2" y="3" width="12" height="11" rx="2.5" /><path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" />
        </svg>
      </button>

      {abierto && (
        <div role="dialog" aria-label="Elegir fecha" onClick={(e) => e.preventDefault()}
          className="absolute left-0 z-50 mt-2 w-[304px] max-w-[calc(100vw-2rem)] origin-top rounded-[18px] bg-panel p-3 shadow-[0_12px_40px_rgb(0_0_0/0.14),0_0_0_1px_rgb(0_0_0/0.04)] motion-safe:animate-[abrir_150ms_var(--ease-salida)]">
          <div className="mb-2 flex items-center justify-between">
            <button type="button" onClick={() => irMes(mesAnterior)} disabled={!hayAnterior} aria-label="Mes anterior"
              className="flex h-10 w-10 items-center justify-center rounded-full text-tinta hover:bg-papel disabled:opacity-30 disabled:hover:bg-transparent">
              <svg aria-hidden="true" width="9" height="14" viewBox="0 0 9 14"><path d="M7.5 1.5L2 7l5.5 5.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            <p aria-live="polite" className="text-[15px] font-semibold capitalize">{MESES[m]} {y}</p>
            <button type="button" onClick={() => irMes(mesSiguiente)} disabled={!haySiguiente} aria-label="Mes siguiente"
              className="flex h-10 w-10 items-center justify-center rounded-full text-tinta hover:bg-papel disabled:opacity-30 disabled:hover:bg-transparent">
              <svg aria-hidden="true" width="9" height="14" viewBox="0 0 9 14"><path d="M1.5 1.5L7 7l-5.5 5.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </div>
          <div ref={rejilla} role="group" aria-label={`${MESES[m]} ${y}`} className="grid grid-cols-7 gap-y-0.5">
            {DIAS.map((d, i) => <span key={i} aria-hidden="true" title={DIAS_LARGO[i]} className="flex h-8 items-center justify-center text-[12px] font-semibold text-suave">{d}</span>)}
            {celdas.map((f) => {
              const delMes = Number(f.slice(5, 7)) - 1 === m;
              const elegida = f === valida, esHoy = f === hoy, ok = dentro(f);
              return (
                <button key={f} type="button" data-f={f} disabled={!ok} tabIndex={f === foco ? 0 : -1}
                  aria-pressed={elegida} aria-current={esHoy ? "date" : undefined}
                  aria-label={new Intl.DateTimeFormat("es-MX", { dateStyle: "full", timeZone: "UTC" }).format(new Date(ms(f)))}
                  onClick={() => elegir(f)}
                  className={`mx-auto flex h-10 w-10 items-center justify-center rounded-full text-[15px] tabular-nums outline-none transition-colors duration-100
                    focus-visible:ring-2 focus-visible:ring-azul
                    ${elegida ? "bg-azul font-semibold text-sobre-azul" : esHoy ? "font-semibold text-azul ring-1 ring-inset ring-azul/50 hover:bg-papel" : ok ? "hover:bg-papel" : ""}
                    ${!elegida && !esHoy ? (delMes ? "text-tinta" : "text-suave") : ""} ${ok ? "" : "cursor-not-allowed opacity-30"}`}>
                  {Number(f.slice(8, 10))}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-papel pt-2">
            <button type="button" disabled={!dentro(hoy)} onClick={() => elegir(hoy)}
              className="min-h-10 rounded-[12px] px-3 text-[14px] font-semibold text-azul hover:bg-papel disabled:opacity-30 disabled:hover:bg-transparent">Hoy</button>
            {!required && valida && (
              <button type="button" onClick={() => { if (value === undefined) setInterno(""); onChange?.(""); setAbierto(false); boton.current?.focus(); }}
                className="min-h-10 rounded-[12px] px-3 text-[14px] text-suave hover:bg-papel">Quitar</button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
