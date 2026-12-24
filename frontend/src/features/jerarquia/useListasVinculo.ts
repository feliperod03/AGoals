import { useQuery } from '@tanstack/react-query'

import { getObjetivos } from '@/api/objetivos'
import { getProyectos } from '@/api/proyectos'
import { CLAVE_OBJETIVOS, CLAVE_PROYECTOS } from '@/lib/clavesListas'

// Consulta neutral de las listas de proyectos y objetivos, para quien solo necesita nombrarlos o elegirlos
// (vincular tareas). No importa `config.ts` ni nada de `agenda/`: así `config.ts` puede usar las claves sin ciclos.

/** Claves de la lista completa. Son las mismas del Cofre y de las páginas de lista: comparten caché e invalidación. */
export { CLAVE_OBJETIVOS, CLAVE_PROYECTOS } from '@/lib/clavesListas'

export function useProyectos() {
  // Envueltas: TanStack pasaría su contexto como `opciones`.
  return useQuery({ queryKey: CLAVE_PROYECTOS, queryFn: () => getProyectos() })
}

export function useObjetivos() {
  return useQuery({ queryKey: CLAVE_OBJETIVOS, queryFn: () => getObjetivos() })
}
