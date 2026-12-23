// Claves de las seis listas completas que se guardan como copia en el dispositivo (S2). Viven aquí, en un módulo
// neutro, para que `features/copia/` y las funcionalidades que la usan no se importen entre sí en círculo.
// Toda invalidación por prefijo (`['tareas']`, `['eventos']`…) las cubre.

export const CLAVE_TAREAS_TODAS = ['tareas', 'todas'] as const
/** `GET /api/eventos` sin parámetros: todos los eventos del usuario, por inicio e id. */
export const CLAVE_EVENTOS_TODOS = ['eventos', 'todos'] as const
export const CLAVE_RECORDATORIOS = ['recordatorios'] as const
export const CLAVE_PROYECTOS = ['proyectos'] as const
export const CLAVE_OBJETIVOS = ['objetivos'] as const
export const CLAVE_IDEAS = ['ideas'] as const
