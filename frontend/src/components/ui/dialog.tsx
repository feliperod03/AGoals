import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import * as React from 'react'

import { cn } from '@/lib/utils'
import { enfocarRespaldo } from './focoRespaldo'
import { PULSAR } from './pulsar'
import { tomarDisparador } from './retornoFoco'
import { TACTIL_CUADRADO } from './tactil'

// Dialog al estilo shadcn sobre Radix: Radix se ocupa del foco dentro (queda atrapado), de Escape y de
// los roles ARIA. Devolver el foco al cerrar lo hacemos nosotros: sin un `Trigger` de Radix (los
// diálogos se abren con estado), Radix no sabe a quién devolverlo.

const Dialog = DialogPrimitive.Root

function DialogContent(props: React.ComponentProps<typeof DialogPrimitive.Content>) {
  // `DialogContent` se monta siempre (es hijo directo de `Dialog`); el `Portal` de Radix es quien monta
  // lo de adentro solo mientras el diálogo está abierto. Por eso la captura del foco va en el hijo.
  return (
    <DialogPrimitive.Portal>
      <ContenidoAbierto {...props} />
    </DialogPrimitive.Portal>
  )
}

function ContenidoAbierto({ className, children, onCloseAutoFocus, ...props }: React.ComponentProps<typeof DialogPrimitive.Content>) {
  // Se monta al abrir, justo antes de que Radix mueva el foco adentro: lo que tiene el foco ahora es el
  // disparador (o, si lo abrió un ítem de menú, el botón del menú). Se lee una sola vez.
  const [disparador] = React.useState(() => tomarDisparador() ?? document.activeElement)

  function alCerrarFoco(e: Event) {
    onCloseAutoFocus?.(e)
    if (e.defaultPrevented) return // el consumidor decide a dónde va el foco
    e.preventDefault()
    if (disparador instanceof HTMLElement && disparador !== document.body && disparador.isConnected) disparador.focus()
    else enfocarRespaldo() // el disparador ya no existe: antes el foco caía a <body>
  }

  return (
    <>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-tx/40 dark:bg-black/60 data-[state=open]:entra-fundido" />
      <DialogPrimitive.Content
        className={cn(
          // Angosto: casi todo el ancho y alto con scroll interno; ancho: columna centrada.
          'fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 scroll-pb-24 overflow-y-auto rounded-card bg-card p-5 text-tx shadow-card outline-none sm:p-6',
          'data-[state=open]:entra-flotante',
          className,
        )}
        onCloseAutoFocus={alCerrarFoco}
        {...props}
      >
        {children}
        <DialogPrimitive.Close
          aria-label="Cerrar"
          className={cn(
            'absolute top-3 right-3 inline-flex size-9 items-center justify-center rounded-full text-mut hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
            TACTIL_CUADRADO,
            PULSAR,
          )}
        >
          <X className="size-4" aria-hidden="true" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </>
  )
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn('pr-10 font-serif text-[22px] leading-tight', className)} {...props} />
}

function DialogDescription({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn('mt-1 text-sm text-mut', className)} {...props} />
}

/**
 * Pie común de los diálogos (M1b, H-41): los botones quedan pegados al borde inferior de `DialogContent`, que es el
 * que se desplaza, y siempre se ven. Debe ir al final del contenido, dentro de ese contenedor. Los márgenes
 * negativos y el `bottom` negativo igualan su relleno (p-5 / sm:p-6): `sticky` mide desde el borde del CONTENIDO, no del
 * relleno, y sin eso el pie quedaría 20 px arriba del borde con el contenido asomando por debajo; el fondo
 * `bg-card` lo tapa. Con puntero táctil lleva un filo y algo de aire arriba que separan los botones de lo que se desplaza por detrás.
 */
function DialogFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        'sticky -bottom-5 z-10 -mx-5 -mb-5 flex flex-wrap items-center justify-end gap-2 bg-card px-5 pb-5 pointer-coarse:border-t pointer-coarse:border-line pointer-coarse:pt-3 sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:px-6 sm:pb-6',
        className,
      )}
      {...props}
    />
  )
}

export { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle }
