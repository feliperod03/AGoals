// Tareas que deben terminar antes de que la página se vaya (cerrar sesión, «Actualizar» de la PWA, que recarga):
// cada módulo con trabajo pendiente se registra aquí, y quien se va las espera con un tiempo máximo. Vive en `lib/`
// para que `sesion/` y `app/` no necesiten importar de ninguna funcionalidad.

type Tarea = () => Promise<unknown>

const tareas = new Set<Tarea>()

/** Registra una tarea; devuelve cómo darla de baja. */
export function registrarAntesDeSalir(tarea: Tarea): () => void {
  tareas.add(tarea)
  return () => {
    tareas.delete(tarea)
  }
}

/** Ejecuta todas las tareas a la vez y espera a que terminen, o a `maxMs`. Una que falla no frena a las demás. */
export async function ejecutarAntesDeSalir(maxMs = 5000): Promise<void> {
  if (tareas.size === 0) return
  const todas = [...tareas].map((t) => {
    try {
      return Promise.resolve(t()).catch(() => undefined)
    } catch {
      return Promise.resolve()
    }
  })
  let reloj: ReturnType<typeof setTimeout> | undefined
  const limite = new Promise<void>((resolver) => {
    reloj = setTimeout(resolver, maxMs)
  })
  try {
    await Promise.race([Promise.all(todas), limite])
  } finally {
    clearTimeout(reloj)
  }
}
