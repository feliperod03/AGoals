import { Archive, CalendarDays, FolderKanban, Lightbulb, LogOut, Monitor, Moon, Sun, Target, type LucideIcon } from 'lucide-react'
import { useRef } from 'react'
import { matchPath, NavLink, Outlet, useLocation } from 'react-router-dom'

import { AvisoVencidos } from '@/features/agenda/AvisoVencidos'
import { MantenerCopia } from '@/features/copia/MantenerCopia'
import { AdoptarHuerfanas } from '@/features/ideas/AdoptarHuerfanas'
import { useSeguirEscribiendo } from '@/features/ideas/useSeguirEscribiendo'
import { PendientesDelLayout } from '@/features/pendientes/PendientesDelLayout'
import { PULSAR } from '@/components/ui/pulsar'
import { TACTIL } from '@/components/ui/tactil'
import { useSalir } from '@/features/sesion/useSalir'
import { useSesion } from '@/features/sesion/useSesion'
import { cn } from '@/lib/utils'
import type { Preferencia } from './tema'
import { siguientePreferencia } from './tema'
import { useEntradaPagina } from './useEntradaPagina'
import { useTema } from './useTema'

const SECCIONES: { ruta: string; texto: string; icono: LucideIcon }[] = [
  { ruta: '/', texto: 'Hoy', icono: Sun },
  { ruta: '/cofre', texto: 'Cofre', icono: Archive },
  { ruta: '/calendario', texto: 'Calendario', icono: CalendarDays },
  { ruta: '/proyectos', texto: 'Proyectos', icono: FolderKanban },
  { ruta: '/objetivos', texto: 'Objetivos', icono: Target },
  { ruta: '/ideas', texto: 'Ideas', icono: Lightbulb },
]

const TEMAS: Record<Preferencia, { texto: string; icono: LucideIcon }> = {
  sistema: { texto: 'Sistema', icono: Monitor },
  claro: { texto: 'Claro', icono: Sun },
  oscuro: { texto: 'Oscuro', icono: Moon },
}

/** Botón que cicla Sistema → Claro → Oscuro; el texto visible es el estado actual. */
function BotonTema() {
  const { preferencia, ciclar } = useTema()
  const { texto, icono: Icono } = TEMAS[preferencia]
  return (
    <button
      type="button"
      onClick={ciclar}
      aria-label={`Tema: ${texto}. Cambiar a ${TEMAS[siguientePreferencia(preferencia)].texto}`}
      className={`ml-auto flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium text-mut hover:bg-line/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${TACTIL} ${PULSAR}`}
    >
      <Icono className="size-4" aria-hidden="true" />
      {texto}
    </button>
  )
}

/** Usuario de la sesión y «Salir». Si el logout falla igual se limpia todo y se va a /login (ver `useSalir`). */
function CuentaYSalir() {
  const { data: usuario } = useSesion()
  const salir = useSalir()
  const nombre = usuario?.nombreUsuario || usuario?.email
  return (
    <div className="flex items-center gap-2 border-t border-line px-5 py-2 max-md:shrink-0 max-md:border-t-0 max-md:py-0 max-md:pr-3 max-md:pl-0 md:mt-auto md:py-4">
      {/* Debajo de md no cabe junto a Tema y Salir: queda oculto y el correo sigue en el `title`. */}
      <span title={usuario?.email} className="min-w-0 flex-1 truncate text-xs text-mut max-md:hidden">
        {nombre}
      </span>
      <button
        type="button"
        onClick={() => salir.mutate()}
        disabled={salir.isPending}
        className={`flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium text-mut hover:bg-line/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50 ${TACTIL} ${PULSAR}`}
      >
        <LogOut className="size-4" aria-hidden="true" />
        {salir.isPending ? 'Saliendo…' : 'Salir'}
      </button>
    </div>
  )
}

/**
 * Marco de la app. Responsive solo con CSS y con un único `<nav>` en el DOM: en pantallas anchas (md+) la barra es
 * una columna fija a la izquierda; debajo de md, el encabezado (AGoals · Tema · Salir) es una fila arriba y la
 * navegación pasa a una barra inferior fija con las seis secciones (ícono + etiqueta), alcanzable con el pulgar.
 * `main` y el `Aviso` reservan su alto (`--alto-nav-movil` + zona segura) para no quedar tapados; z-40, bajo los
 * diálogos y menús (z-50).
 */
export function Layout() {
  const seguirEscribiendo = useSeguirEscribiendo()
  const { pathname } = useLocation()
  // La misma regla que `NavLink` (con `end` solo en la raíz); -1 = ninguna sección.
  const activa = SECCIONES.findIndex(({ ruta }) => matchPath({ path: ruta, end: ruta === '/' }, pathname) !== null)
  const pagina = useRef<HTMLDivElement>(null)
  useEntradaPagina(pagina)
  return (
    <div className="flex min-h-screen flex-col pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] md:flex-row">
      <aside className="border-b border-line bg-side max-md:flex max-md:items-center md:sticky md:top-0 md:flex md:h-screen md:w-60 md:shrink-0 md:flex-col md:border-r md:border-b-0">
        <div className="flex items-center gap-3 px-5 pt-4 max-md:min-w-0 max-md:flex-1 max-md:px-4 max-md:py-1 md:pt-6">
          <span className="font-serif text-2xl font-semibold text-tx">AGoals</span>
          <BotonTema />
        </div>
        <nav
          aria-label="Secciones"
          data-nav-movil
          className="flex gap-1 md:flex-col md:overflow-x-auto md:p-4 md:[scrollbar-width:none] max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-40 max-md:grid max-md:h-[calc(var(--alto-nav-movil)+env(safe-area-inset-bottom))] max-md:grid-cols-6 max-md:items-stretch max-md:border-t max-md:border-line max-md:bg-side max-md:px-0.5 max-md:pt-1.5 max-md:pb-[calc(0.375rem+env(safe-area-inset-bottom))] max-md:pr-[calc(0.125rem+env(safe-area-inset-right))] max-md:pl-[calc(0.125rem+env(safe-area-inset-left))]"
        >
          {/*
            A1: píldora de la barra inferior (en el PC el fondo lo lleva el enlace). `absolute` dentro de la columna 1 de la
            rejilla (con las líneas finales: sin ellas llegaría al borde): mide lo mismo que una celda sin medir nada, y cada paso es su ancho más el `gap-1`.
          */}
          {activa >= 0 && (
            <span
              aria-hidden="true"
              data-pildora={SECCIONES[activa]?.ruta}
              className="absolute inset-0 [grid-area:1/1/2/2] rounded-2xl bg-acc ease-(--curva-entrar) motion-safe:transition-transform motion-safe:duration-(--dur-entrar) md:hidden"
              style={{ transform: `translateX(calc(${activa} * (100% + 0.25rem)))` }}
            />
          )}
          {SECCIONES.map(({ ruta, texto, icono: Icono }) => (
            <NavLink
              key={ruta}
              to={ruta}
              end={ruta === '/'}
              className={({ isActive }) =>
                cn(
                  'flex shrink-0 items-center gap-3 rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap max-md:relative',
                  TACTIL,
                  PULSAR,
                  'max-md:min-w-0 max-md:flex-col max-md:justify-center max-md:gap-0.5 max-md:rounded-2xl max-md:px-0 max-md:py-1 max-md:text-[10.5px] max-md:leading-tight max-md:tracking-tight',
                  isActive ? 'max-md:font-semibold' : '',
                  isActive ? 'text-acc-tx md:bg-acc' : 'text-tx hover:bg-line/60 active:bg-line/60',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Icono className={cn('size-4', isActive ? 'text-acc-tx' : 'text-gold')} aria-hidden="true" />
                  <span className="max-md:max-w-full max-md:truncate">{texto}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <CuentaYSalir />
      </aside>

      <main className="min-w-0 flex-1 px-4 py-6 max-md:pb-[calc(var(--alto-nav-movil)+env(safe-area-inset-bottom)+1.5rem)] md:px-10 md:py-8">
        <AvisoVencidos />
        {/* Sin conexión y lo anotado por enviar: en el flujo, bajo el aviso de vencidos (que es sticky). */}
        <PendientesDelLayout alSeguirEscribiendo={seguirEscribiendo} />
        {/* Ideas nuevas que quedaron sin hoja (la app murió con ella abierta): pasan a la cola. */}
        <AdoptarHuerfanas />
        {/* S2: trae las listas de la copia que falten o estén viejas (sin interfaz). */}
        <MantenerCopia />
        {/* Sin `key`: remontar la hoja de una idea nueva al guardarse perdería el foco y el autoguardado. */}
        <div ref={pagina}>
          <Outlet />
        </div>
      </main>
    </div>
  )
}
