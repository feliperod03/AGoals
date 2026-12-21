import { describe, expect, it } from 'vitest'

// M1b (H-41): todo diálogo con botones de acción usa `DialogFooter`. Se lee el código fuente de cada componente de `features/`
// (Vite lo entrega como texto; basta con que use `<DialogContent`) para que un diálogo nuevo no vuelva a armar su propio pie. (Un grupo interno `justify-end` dentro del pie, como el de Tarea y Evento, es válido.)
const fuentes = import.meta.glob('/src/features/**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

// Sin pie: sus acciones son la propia lista de opciones (Crear una nueva / Vincular una existente / elegir una tarea).
const SIN_PIE = ['SubtareaDialog.tsx', 'AgregarProyectoDialog.tsx', 'RecomendacionDialog.tsx']

const nombre = (ruta: string) => ruta.split('/').pop()!
const conContenido = Object.entries(fuentes).filter(([ruta, src]) => !ruta.includes('.test.') && src.includes('<DialogContent'))

describe('pie común de los diálogos', () => {
  it('encuentra los diálogos de la app', () => {
    expect(conContenido.length).toBeGreaterThanOrEqual(17)
  })

  it.each(conContenido.filter(([ruta]) => !SIN_PIE.includes(nombre(ruta))).map(([ruta, src]) => [nombre(ruta), src]))(
    '%s usa DialogFooter',
    (_, src) => {
      expect(src).toMatch(/import \{[^}]*\bDialogFooter\b[^}]*\} from '@\/components\/ui\/dialog'/)
      expect(src).toContain('<DialogFooter')
    },
  )

  it('los exentos de verdad no tienen botones Cancelar/Guardar propios', () => {
    for (const [ruta, src] of conContenido.filter(([r]) => SIN_PIE.includes(nombre(r)))) {
      expect(src, nombre(ruta)).not.toContain('<DialogFooter')
    }
  })
})
