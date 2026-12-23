import { ApiError } from '@/api/client'
import { registrarAntesDeSalir } from '@/lib/antesDeSalir'
import { aIsoConDesfase } from '@/lib/fechas'
import type { Idea, IdeaRequest } from '@/types/idea'
import { avisarBorradores } from './avisoBorradores'
import type { Borrador, IntentoIdea } from './borrador'
import { camposDe, camposIguales, cuerpoDe, hayCambios, tituloValido, type CamposIdea } from './campos'
import { cuerpoDeIdeaNueva, fusionar, tituloDerivado, tomarDelServidor, type CampoEnConflicto } from './fusion'

// Autoguardado de UNA idea, sin React (se prueba con temporizadores falsos). Reglas:
// - Una sola escritura en vuelo. Lo que se teclea durante una escritura sale en otra al terminar, con lo último.
// - `local` (lo que se ve) solo lo cambia la persona o una acción explícita: ninguna respuesta del servidor lo pisa.
// - El PUT reemplaza todo: siempre los cinco campos (`cuerpoDe`), con el vínculo y la conclusión vigentes.
// - No sale ningún PUT hasta haber comprobado con un GET fresco que la idea no cambió en otro dispositivo. Eso vale al
//   abrir Y tras un fallo de red o 5xx, al volver a primer plano y al volver la conexión (`requiereGet`): ningún camino
//   (tecla, Reintentar, online, vaciar, desmontaje) manda un PUT mientras falte ese GET.
// - Un PUT que falló por red o 5xx pudo haberse aplicado igual: su cuerpo se recuerda (`sinConfirmar`, también en el
//   borrador) y, si el GET trae justo eso, es lo de este mismo dispositivo y sirve de ancestro (no hay conflicto falso).
// - El controlador vive en un registro FUERA de React: si la pantalla se desmonta (Atrás, otra sección, un 401), la
//   escritura pendiente sigue y termina; después se libera solo.
// - No hay reintentos automáticos con espera: se reintenta con el botón, al seguir escribiendo, al volver la conexión
//   y al volver a primer plano. (Una idea NUEVA guardada en el dispositivo, además, cada 30 s: lo hace `useHojaIdea`.)
// - S1b, idea NUEVA: un solo dueño, la hoja (este controlador) o la cola de pendientes. Antes de cada POST se anota el
//   intento en el borrador; si hubo uno sin respuesta, antes de repetir se concilia. Sin pantalla, si no se pudo crear
//   (red, 5xx, tiempo, sesión sin confirmar o vencida, o un rechazo), pasa a la cola: primero se escribe la cola y
//   DESPUÉS se borra el borrador. El candado entre pestañas (`candado`) se sostiene mientras el controlador vive.

export type Fase =
  | 'nueva' //          idea nueva todavía vacía (no hay nada que guardar)
  | 'sinTitulo' //      idea nueva con descripción y sin título: no sale el POST hasta que haya uno
  | 'cargando' //       sin idea todavía (primer GET en curso)
  | 'errorCarga' //     el primer GET falló y no hay nada que mostrar
  | 'verificando' //    hay idea (de la caché o del borrador) y falta el GET fresco: se escribe, no sale nada
  | 'conflicto' //      el mismo campo cambió aquí y en otro dispositivo: elige la persona
  | 'limpio' //         «Guardado»
  | 'esperando' //      cambios sin enviar (~1 s tras la última tecla)
  | 'guardando' //      una escritura en vuelo
  | 'error' //          «No se guardó · Reintentar»
  | 'enDispositivo' //  idea nueva que no pudo crearse por ahora (red, 5xx, sesión sin confirmar), con copia local
  | 'noExiste' //       404: la idea ya no existe (lo escrito queda)
  | 'sesionPerdida' //  401
  | 'cerrado' //        borrada, o guardada como idea nueva

export interface ConflictoHoja {
  campos: CampoEnConflicto[]
  servidor: CamposIdea
}

/** Foto del controlador para la pantalla (referencia estable mientras nada cambie). */
export interface EstadoHoja {
  fase: Fase
  /** `null` en una idea nueva hasta que el servidor la crea. */
  id: number | null
  base: Idea | null
  local: CamposIdea | null
  /** Mensaje del último fallo (guardar o cargar), tal cual lo dio el servidor o el cliente. */
  mensajeError: string | null
  conflicto: ConflictoHoja | null
  /** Hay algo sin confirmar por el servidor (cambios, o una escritura en vuelo). */
  pendiente: boolean
  tituloVacio: boolean
  /** No se pudo escribir la copia local (localStorage lleno o bloqueado). */
  sinCopia: boolean
  /** Hay una acción (concluir, reabrir, borrar) en curso. */
  ocupada: boolean
  /** «Guardarla como idea nueva» en curso (su POST vuela). */
  guardandoComoNueva: boolean
  editable: boolean
}

export interface ApiHoja {
  getIdea: (id: number) => Promise<Idea>
  actualizarIdea: (id: number, request: IdeaRequest) => Promise<Idea>
  crearIdea: (request: IdeaRequest) => Promise<Idea>
}

export interface Dependencias {
  api: ApiHoja
  /** La idea que ya estaba en la caché de la lista (se ve y se edita al instante, sin guardar hasta el GET fresco). */
  ideaInicial: Idea | null
  leerBorrador: () => Borrador | null
  /** `false` si no se pudo escribir. */
  escribirBorrador: (base: CamposIdea, local: CamposIdea, enviado: CamposIdea | null, intento?: IntentoIdea | null) => boolean
  borrarBorrador: () => void
  /** Una escritura (PUT, PATCH, POST) la confirmó el servidor. `desmontada`: la pantalla ya no está. */
  alGuardar: (idea: Idea, desmontada: boolean) => void
  /** Llegó la versión fresca (GET): la lista puede ponerse al día sin invalidar nada. */
  alActualizar: (idea: Idea) => void
  alBorrar: (id: number, desmontada: boolean) => void
  /** Una idea nueva se creó: el borrador pasa a guardarse con su id (solo en las hojas nuevas). */
  alCreada?: (idea: Idea) => void
  // --- Solo ideas nuevas (S1b). Sin estas, el controlador se comporta como antes. ---
  /** ¿Está confirmada la sesión de este usuario? Si no, el POST no sale (la hoja se queda con la copia local). */
  sesionConfirmada?: () => boolean
  /** Busca en el servidor la idea de un intento sin respuesta. `null` si no está; lanza si el GET falla. */
  conciliar?: (intento: IntentoIdea) => Promise<Idea | null>
  /** La idea creada (o hallada) es de esta hoja: ningún elemento de la cola la reclama. */
  atribuir?: (idServidor: number) => void
  /** Pasa la idea a la cola. `false` si no se pudo escribir (entonces el borrador queda). */
  traspasar?: (traspaso: Traspaso) => boolean
  /** Toma el candado de la hoja entre pestañas; devuelve cómo soltarlo. */
  candado?: () => () => void
  /** Espera tras la última tecla (ms). */
  esperaMs?: number
  /** Espera para escribir el borrador local (ms). */
  borradorMs?: number
}

export interface Traspaso {
  cuerpo: IdeaRequest
  intento: IntentoIdea | null
  /** Solo un 4xx definitivo (nunca un 401: ese se envía solo al volver a entrar). */
  rechazo: { status: number; mensaje: string } | null
}

/** Mensaje de una idea nueva que no sale porque la sesión no está confirmada. */
export const MENSAJE_SIN_SESION = 'Todavía no se pudo confirmar la sesión con el servidor.'

/** Un fallo que se arregla solo reintentando (no un rechazo del servidor). El 401 va aparte. */
function esRecuperable(status: number): boolean {
  return status === 0 || status >= 500 || status === 403 || status === 408 || status === 429 || (status >= 200 && status < 300)
}

export const ESPERA_AUTOGUARDADO_MS = 1000
export const ESPERA_BORRADOR_MS = 300
/** Pasado este tiempo sin respuesta del servidor, la primera tecla en una hoja limpia pide un GET antes de enviar. */
export const REVALIDAR_TRAS_MS = 30_000

export type ResultadoAccion<T> = { ok: true; valor: T } | { ok: false; motivo: 'bloqueada' | 'sin-guardar' | 'error'; mensaje: string; error?: unknown }

interface Registro {
  alta: () => void
  baja: () => void
  /** Una idea nueva ya tiene id: el controlador pasa a registrarse con él. */
  mover?: (id: number) => void
}

const CAMPOS_VACIOS: CamposIdea = { titulo: '', descripcion: '', conclusion: '', proyectoId: null, objetivoId: null }

const estadoDe = (e: unknown) => (e instanceof ApiError ? e.status : 0)
const mensajeDe = (e: unknown) => (e instanceof Error ? e.message : 'Ocurrió un error inesperado.')

export class Autoguardado {
  /** `null` en una idea nueva hasta que el POST la crea. */
  private idActual: number | null
  private readonly d: Dependencias
  private readonly registro: Registro | null

  private base: Idea | null
  private local: CamposIdea | null
  /** Lo que tenía el servidor cuando se empezó a escribir; solo mientras falta el GET fresco. */
  private ancestro: CamposIdea | null
  private verif: 'pendiente' | 'ok' | 'fallo' = 'pendiente'
  /** Después de un fallo de red/5xx o de volver a primer plano: falta un GET fresco antes del próximo PUT. */
  private requiereGet = false
  /** Cuerpo del último PUT sin respuesta (pudo aplicarse). */
  private sinConfirmar: CamposIdea | null = null
  private getEnCurso: Promise<void> | null = null
  private enVuelo: Promise<void> | null = null
  /** El POST de «Guardarla como idea nueva» en vuelo: una segunda llamada recibe esta misma promesa. */
  private creandoCopia: Promise<Idea | null> | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private timerBorrador: ReturnType<typeof setTimeout> | null = null
  private errorGuardar: string | null = null
  private errorCarga: string | null = null
  private conflicto: ConflictoHoja | null = null
  private terminal: 'noExiste' | 'sesionPerdida' | 'cerrado' | null = null
  private pausas = 0
  private vaciando = 0
  private pantallas = 0
  private iniciado = false
  private muerto = false
  private reintento400 = false
  /** Suma 1 cuando empieza o termina cualquier escritura: un GET que salió antes de eso puede venir viejo. */
  private escrituras = 0
  private sinCopia = false
  /** Cuándo respondió el servidor por última vez para esta idea (GET, PUT, PATCH o POST). */
  private ultimaRespuesta = Date.now()
  private bajaAntes: (() => void) | null = null
  // --- Idea nueva (S1b) ---
  /** El último POST sin respuesta clara (también en el borrador). */
  private intento: IntentoIdea | null = null
  /** `errorGuardar` es de los que se arreglan solos (red, 5xx, tiempo, sesión sin confirmar). */
  private recuperable = false
  /** Un 4xx definitivo del POST. */
  private rechazo: { status: number; mensaje: string } | null = null
  /** Ya pasó a la cola: este controlador no hace nada más. */
  private traspasada = false
  private soltarCandado: (() => void) | null = null
  private estado: EstadoHoja
  private readonly oyentes = new Set<() => void>()

  constructor(id: number | null, dependencias: Dependencias, registro: Registro | null = null) {
    this.idActual = id
    this.d = dependencias
    this.registro = registro
    this.base = dependencias.ideaInicial
    const borrador = dependencias.leerBorrador()
    const deLaCache = this.base ? camposDe(this.base) : null
    if (id === null) {
      // Idea nueva: no hay nada que pedir al servidor. Empieza vacía o con el borrador que se eligió recuperar.
      this.local = borrador ? borrador.local : CAMPOS_VACIOS
      this.intento = borrador?.intento ?? null
      this.ancestro = null
      this.verif = 'ok'
      this.iniciado = true
    } else {
      this.local = borrador ? borrador.local : deLaCache
      this.ancestro = borrador ? borrador.base : deLaCache
      this.sinConfirmar = borrador?.enviado ?? null
    }
    this.estado = this.armarEstado()
  }

  get id(): number | null {
    return this.idActual
  }

  /** El id para hablar con el servidor; solo se usa en los caminos que ya comprobaron que existe. */
  private get idN(): number {
    return this.idActual as number
  }

  private hayContenido(): boolean {
    return this.local !== null && (this.local.titulo.trim() !== '' || this.local.descripcion.trim() !== '')
  }

  // --- Lo que ve la pantalla ---------------------------------------------------------------------

  suscribir = (oyente: () => void): (() => void) => {
    this.oyentes.add(oyente)
    return () => {
      this.oyentes.delete(oyente)
    }
  }

  leer = (): EstadoHoja => this.estado

  private get espera() {
    return this.d.esperaMs ?? ESPERA_AUTOGUARDADO_MS
  }

  private sucio(): boolean {
    if (!this.local) return false
    if (this.idActual === null) return this.hayContenido()
    return this.base ? hayCambios(this.local, this.base) : true
  }

  private calcularFase(): Fase {
    if (this.terminal) return this.terminal
    if (this.idActual === null) {
      if (this.enVuelo) return 'guardando'
      if (this.errorGuardar) return this.recuperable && !this.sinCopia ? 'enDispositivo' : 'error'
      if (!this.hayContenido()) return 'nueva'
      return this.local && tituloValido(this.local.titulo) ? 'esperando' : 'sinTitulo'
    }
    if (!this.base) return this.verif === 'fallo' ? 'errorCarga' : 'cargando'
    if (this.conflicto) return 'conflicto'
    if (this.verif === 'pendiente') return 'verificando'
    if (this.errorGuardar) return 'error'
    // A4: sin poder comprobar la versión fresca no sale ningún PUT; con cambios se dice «No se guardó».
    if (this.verif === 'fallo') return this.sucio() ? 'error' : 'limpio'
    if (this.enVuelo) return 'guardando'
    if (this.timer || this.sucio()) return 'esperando'
    return 'limpio'
  }

  private armarEstado(): EstadoHoja {
    const fase = this.calcularFase()
    return {
      fase,
      id: this.idActual,
      base: this.base,
      local: this.local,
      mensajeError: this.errorGuardar ?? this.errorCarga,
      conflicto: this.conflicto,
      pendiente: this.enVuelo !== null || this.sucio(),
      tituloVacio: this.local !== null && this.local.titulo.trim() === '',
      sinCopia: this.sinCopia,
      ocupada: this.pausas > 0,
      guardandoComoNueva: this.creandoCopia !== null,
      editable: this.local !== null && this.terminal === null && this.conflicto === null,
    }
  }

  private notificar() {
    this.estado = this.armarEstado()
    for (const o of [...this.oyentes]) o()
  }

  // --- Ciclo de vida -----------------------------------------------------------------------------

  /** La pantalla se conecta. Devuelve cómo desconectarla (una sola vez). */
  conectar(): () => void {
    this.pantallas++
    if (this.muerto) {
      // Se liberó y alguien la vuelve a usar: se comprueba de nuevo contra el servidor.
      this.muerto = false
      this.iniciado = false
      this.ancestro = this.base ? camposDe(this.base) : this.ancestro
    }
    this.alta()
    // Una hoja nueva que arranca con un borrador (se eligió «Seguir con ella») lo envía sin esperar una tecla.
    if (this.idActual === null && this.sucio()) this.programar()
    if (!this.iniciado) {
      this.iniciado = true
      void this.verificar()
    }
    let activa = true
    return () => {
      if (!activa) return
      activa = false
      this.pantallas--
      // StrictMode (y los remontajes rápidos) desmontan y montan en el mismo instante: se decide en una microtarea.
      queueMicrotask(() => this.alQuedarSinPantalla())
    }
  }

  private alta() {
    if (!this.bajaAntes) this.bajaAntes = registrarAntesDeSalir(() => this.vaciarInterno())
    if (this.idActual === null && !this.soltarCandado && this.d.candado) this.soltarCandado = this.d.candado()
    this.registro?.alta()
  }

  private alQuedarSinPantalla() {
    if (this.pantallas > 0 || this.muerto) return
    this.persistir(true)
    // Sin pantalla no hay nada que esperar: lo pendiente sale ya (si falta el GET fresco, primero ese).
    if (this.idActual === null) {
      // Idea nueva: al salir con algo escrito se crea (con un título derivado si falta); vacía, no se crea nada. Si no
      // se puede crear ahora, pasa a la cola.
      if (this.puedeEnviar() && this.hayContenido()) void this.enviar(true)
      this.traspasarSiHaceFalta()
    } else if (this.puedeEnviar() && this.sucio()) void this.enviar()
    else if (this.sucio()) this.revalidarSiHaceFalta()
    this.revisarVida()
    this.notificar()
  }

  /** Libera el controlador si nadie lo mira y no tiene nada en marcha. El borrador queda escrito. */
  private revisarVida() {
    if (this.pantallas > 0 || this.muerto) return
    if (this.enVuelo || this.getEnCurso || this.timer || this.pausas > 0) return
    this.muerto = true
    this.persistir(true)
    clearTimeout(this.timerBorrador ?? undefined)
    this.bajaAntes?.()
    this.bajaAntes = null
    this.registro?.baja()
    // El candado se suelta al final: lo cubre todo, también el traspaso a la cola.
    this.soltarCandado?.()
    this.soltarCandado = null
  }

  /**
   * Idea nueva sin pantalla que no se pudo crear: pasa a la cola. Primero se escribe la cola y DESPUÉS se borra el
   * borrador; si la cola no se pudo escribir, el borrador queda (y se adopta más tarde). Una hoja vacía no deja nada.
   */
  private traspasarSiHaceFalta(): void {
    if (this.idActual !== null || this.pantallas > 0 || this.muerto || this.traspasada || this.enVuelo) return
    if (!this.d.traspasar || !this.local || !this.hayContenido()) return
    const sesionVencida = this.terminal === 'sesionPerdida'
    if (!sesionVencida && (this.terminal !== null || this.errorGuardar === null)) return
    const cuerpo = this.cuerpoNueva(true)
    if (!cuerpo) return
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    const ok = this.d.traspasar({ cuerpo, intento: this.intento, rechazo: sesionVencida || this.recuperable ? null : this.rechazo })
    if (!ok) return
    this.traspasada = true
    this.d.borrarBorrador()
    // Desde aquí la cola es la dueña: ninguna escritura más del borrador ni del servidor.
    this.terminal = 'cerrado'
    this.notificar()
  }

  // --- Carga y verificación ----------------------------------------------------------------------

  /**
   * Pide la idea fresca y la pasa por la fusión. Sirve para la primera carga y para toda revalidación (`requiereGet`).
   * Una revalidación cuya respuesta pudo salir antes de una escritura o acción se descarta y se vuelve a pedir.
   */
  private verificar(): Promise<void> {
    if (this.idActual === null) return Promise.resolve() // una idea nueva no existe en el servidor: no hay qué comprobar
    if (this.getEnCurso) return this.getEnCurso
    if (this.enVuelo || this.accionEnCurso) {
      this.requiereGet = true
      return Promise.resolve()
    }
    const revalidacion = this.base !== null
    if (!revalidacion) this.verif = 'pendiente'
    this.errorCarga = null
    const escrituras = this.escrituras
    const p = (async () => {
      try {
        const fresca = await this.d.api.getIdea(this.idN)
        if (revalidacion && (this.escrituras !== escrituras || this.enVuelo || this.accionEnCurso || this.terminal)) this.requiereGet = true
        else this.llegoFresca(fresca)
      } catch (e) {
        this.fallaGet(e)
      }
      this.getEnCurso = null
      this.notificar()
      this.revalidarSiHaceFalta()
      this.revisarVida()
    })()
    this.getEnCurso = p
    this.notificar()
    return p
  }

  /** Una acción (concluir, reabrir, borrar) en curso que no está justo vaciando lo pendiente. */
  private get accionEnCurso(): boolean {
    return this.pausas > 0 && this.vaciando === 0
  }

  /** Si quedó pendiente una comprobación y nada la está estorbando, se pide ya. (Tras un GET fallido no se insiste solo.) */
  private revalidarSiHaceFalta() {
    if (!this.requiereGet || this.verif === 'fallo' || this.getEnCurso || this.enVuelo || this.accionEnCurso || this.terminal || this.conflicto || !this.base) return
    void this.verificar()
  }

  private llegoFresca(fresca: Idea) {
    this.verif = 'ok'
    this.requiereGet = false
    this.errorCarga = null
    // Ancestro: lo último confirmado (o con lo que se empezó a escribir, si aún no hubo GET).
    this.aplicarFresca(fresca, this.ancestro ?? (this.base ? camposDe(this.base) : null))
    this.persistir()
    this.programar()
  }

  private fallaGet(e: unknown) {
    const status = estadoDe(e)
    if (status === 401) this.terminal = 'sesionPerdida'
    else if (status === 404) this.terminal = 'noExiste'
    else {
      this.verif = 'fallo'
      this.errorCarga = mensajeDe(e)
    }
  }

  /** Fusiona la versión del servidor con lo escrito. `ancestro` = lo que había cuando se empezó a escribir. */
  private aplicarFresca(fresca: Idea, ancestro: CamposIdea | null) {
    const delServidor = camposDe(fresca)
    // Si el servidor trae justo lo que este dispositivo mandó sin recibir respuesta, eso es lo propio: es el ancestro.
    if (this.sinConfirmar && camposIguales(delServidor, this.sinConfirmar)) ancestro = this.sinConfirmar
    this.sinConfirmar = null
    this.base = fresca
    this.ultimaRespuesta = Date.now()
    this.ancestro = null
    this.d.alActualizar(fresca)
    if (!this.local) {
      this.local = delServidor
      return
    }
    const r = fusionar(ancestro ?? delServidor, this.local, delServidor)
    this.local = r.fusion
    if (r.conflictos.length > 0) this.conflicto = { campos: r.conflictos, servidor: delServidor }
  }

  /** Reintentar: primero el GET si falta comprobar la versión; después, lo pendiente. */
  async reintentar(): Promise<void> {
    if (this.terminal || this.conflicto) return
    if (this.enVuelo) await this.enVuelo
    if (this.verif === 'fallo' || this.requiereGet || !this.base) await this.verificar()
    if (this.errorGuardar) {
      this.limpiarError()
      this.notificar()
    }
    if (this.puedeEnviar() && this.sucio()) await this.enviar()
  }

  /**
   * Al volver a primer plano: ningún PUT sale hasta que un GET fresco pase por la fusión (otro dispositivo pudo
   * cambiar la idea mientras tanto), aunque no haya nada pendiente. Mientras llega se puede escribir. Con una escritura
   * en vuelo se espera a que termine y el GET va después.
   */
  refrescarAlVolver(): void {
    if (this.terminal || this.conflicto) return
    const fase = this.calcularFase()
    if (fase === 'error' || fase === 'enDispositivo') {
      void this.reintentar()
      return
    }
    if (!this.base) return
    this.requiereGet = true
    this.notificar()
    if (this.verif === 'fallo') void this.verificar()
    else this.revalidarSiHaceFalta()
  }

  /** Volvió la conexión. */
  alReconectar(): void {
    if (this.errorGuardar || this.errorCarga) void this.reintentar()
    else this.refrescarAlVolver() // B0: sin errores también: pudo cambiar en otro dispositivo mientras no había red
  }

  /** La app pasa a segundo plano o la página se va: la copia local ya, y lo pendiente sale sin esperar. */
  alOcultarse(): void {
    this.persistir(true)
    if (this.puedeEnviar() && this.sucio()) void this.enviar()
  }

  // --- Edición -----------------------------------------------------------------------------------

  editar(parcial: Partial<CamposIdea>): void {
    if (!this.local || this.terminal || this.conflicto) return
    // B0: una hoja limpia y quieta mucho rato pudo quedar atrás (otro dispositivo escribió): antes del próximo PUT, un GET.
    // Escribiendo de corrido la hoja no está limpia o la última respuesta es reciente: no hay un GET por guardado.
    if (this.base && this.verif === 'ok' && !this.requiereGet && Date.now() - this.ultimaRespuesta > REVALIDAR_TRAS_MS && this.calcularFase() === 'limpio') {
      this.requiereGet = true
    }
    this.local = { ...this.local, ...parcial }
    this.limpiarError()
    this.reintento400 = false
    this.persistir()
    this.programar()
    this.notificar()
    // Tras un fallo o al volver a primer plano, escribir también pide la comprobación pendiente (una sola, no una por tecla).
    if (this.requiereGet && this.verif === 'ok') this.revalidarSiHaceFalta()
  }

  /** Cambia el vínculo y lo guarda sin esperar (es una decisión, no una tecla). Devuelve si quedó guardado. */
  async cambiarVinculo(proyectoId: number | null, objetivoId: number | null): Promise<boolean> {
    this.editar({ proyectoId, objetivoId })
    return this.vaciarInterno()
  }

  resolverConflicto(eleccion: 'mias' | 'servidor'): void {
    const c = this.conflicto
    if (!c || !this.local) return
    this.conflicto = null
    if (eleccion === 'servidor') this.local = tomarDelServidor(this.local, c.servidor, c.campos)
    this.persistir()
    this.programar(true)
    this.notificar()
  }

  // --- Envío -------------------------------------------------------------------------------------

  private puedeEnviar(): boolean {
    // Una idea nueva no tiene versión que comprobar: `requiereGet` no aplica y nunca bloquea el reintento del POST.
    if (this.idActual === null) return !this.muerto && this.terminal === null && this.local !== null && (this.pausas === 0 || this.vaciando > 0)
    return (
      !this.muerto &&
      this.terminal === null &&
      this.base !== null &&
      this.local !== null &&
      this.conflicto === null &&
      this.verif === 'ok' &&
      !this.requiereGet &&
      (this.pausas === 0 || this.vaciando > 0)
    )
  }

  private programar(ya = false): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (!this.puedeEnviar() || !this.sucio()) return
    // Sin título válido el POST no sale (solo al irse la pantalla, con un título derivado).
    if (this.idActual === null && !(this.local && tituloValido(this.local.titulo))) return
    const espera = ya || this.pantallas === 0 ? 0 : this.espera
    this.timer = setTimeout(() => {
      this.timer = null
      void this.enviar()
    }, espera)
  }

  private limpiarError() {
    this.errorGuardar = null
    this.recuperable = false
    this.rechazo = null
  }

  /** El cuerpo del POST de una idea nueva. Sin título válido, solo con `derivar` (al irse la pantalla). */
  private cuerpoNueva(derivar: boolean): IdeaRequest | null {
    return this.local ? cuerpoDeIdeaNueva(this.local, derivar) : null
  }

  /** Idea nueva: UN solo POST. Sin título válido solo sale con `derivar` (al irse la pantalla). */
  private crear(derivar: boolean): Promise<void> {
    if (this.enVuelo) return this.enVuelo
    if (!this.puedeEnviar() || !this.local || !this.hayContenido()) return Promise.resolve()
    const cuerpo = this.cuerpoNueva(derivar)
    if (!cuerpo) return Promise.resolve()
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (this.d.sesionConfirmada && !this.d.sesionConfirmada()) {
      // Sin sesión confirmada no sale nada: la hoja se queda con la copia local y reintenta al confirmarse.
      this.errorGuardar = MENSAJE_SIN_SESION
      this.recuperable = true
      this.persistir(true)
      this.notificar()
      this.traspasarSiHaceFalta()
      return Promise.resolve()
    }
    this.persistir(true)
    this.escrituras++
    this.limpiarError()
    const p = this.cicloCrear(cuerpo)
    this.enVuelo = p
    this.notificar()
    return p
  }

  private async cicloCrear(cuerpo: IdeaRequest): Promise<void> {
    // Arranca en una microtarea: `enVuelo` ya está puesto cuando se anota el intento.
    await Promise.resolve()
    let respuesta: Idea | null = null
    let fallo: unknown = null
    try {
      // Hubo un POST sin respuesta clara: antes de repetirlo, ¿ya está en el servidor? (Si el GET falla, no sale nada.)
      if (this.intento && this.d.conciliar) respuesta = await this.d.conciliar(this.intento)
      if (!respuesta) {
        // El intento se anota ANTES del POST. Si no se puede anotar, se manda igual (mejor un duplicado que una pérdida).
        this.intento = { cuerpo, en: aIsoConDesfase(new Date()) }
        this.persistir(true)
        respuesta = await this.d.api.crearIdea(cuerpo)
      }
    } catch (e) {
      fallo = e
    }
    this.enVuelo = null
    this.escrituras++
    if (respuesta) {
      this.d.atribuir?.(respuesta.id)
      this.intento = null
      this.idActual = respuesta.id
      this.base = respuesta
      this.ultimaRespuesta = Date.now()
      this.verif = 'ok'
      this.requiereGet = false
      this.limpiarError()
      this.sinCopia = false
      // Desde aquí la idea es una más: el borrador y el registro pasan a su id (lo que se siga escribiendo sale por PUT).
      this.d.alCreada?.(respuesta)
      this.registro?.mover?.(respuesta.id)
      this.d.alGuardar(respuesta, this.pantallas === 0)
      this.persistir()
    } else {
      const status = estadoDe(fallo)
      if (status === 401) {
        this.terminal = 'sesionPerdida'
      } else {
        this.errorGuardar = mensajeDe(fallo)
        this.recuperable = esRecuperable(status)
        this.rechazo = this.recuperable ? null : { status, mensaje: this.errorGuardar }
      }
      this.persistir(true)
    }
    this.notificar()
    // Lo escrito mientras volaba el POST sale ya, por PUT y con lo último.
    if (!this.errorGuardar && this.terminal === null && this.puedeEnviar() && this.sucio()) await this.enviar()
    this.traspasarSiHaceFalta()
    this.revisarVida()
    this.notificar()
  }

  private enviar(derivar = false): Promise<void> {
    if (this.enVuelo) return this.enVuelo
    if (this.idActual === null) return this.crear(derivar)
    if (!this.puedeEnviar() || !this.base || !this.local || !hayCambios(this.local, this.base)) return Promise.resolve()
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    const cuerpo = cuerpoDe(this.local, this.base)
    // Por si la respuesta se pierde: se recuerda qué se mandó (también en el borrador, para recargas).
    this.sinConfirmar = { titulo: cuerpo.titulo, descripcion: cuerpo.descripcion ?? '', conclusion: cuerpo.conclusion ?? '', proyectoId: cuerpo.proyectoId, objetivoId: cuerpo.objetivoId }
    this.persistir(true)
    this.escrituras++
    this.errorGuardar = null
    const p = this.ciclo(cuerpo)
    this.enVuelo = p
    this.notificar()
    return p
  }

  private async ciclo(cuerpo: IdeaRequest): Promise<void> {
    let respuesta: Idea | null = null
    let fallo: unknown = null
    try {
      respuesta = await this.d.api.actualizarIdea(this.idN, cuerpo)
    } catch (e) {
      fallo = e
    }
    this.enVuelo = null
    this.escrituras++
    if (respuesta) {
      this.base = respuesta
      this.ultimaRespuesta = Date.now()
      this.sinConfirmar = null
      this.reintento400 = false
      this.errorGuardar = null
      this.sinCopia = false
      this.d.alGuardar(respuesta, this.pantallas === 0)
      this.persistir()
    } else {
      await this.falloDeEscritura(fallo)
    }
    this.notificar()
    // Si al volver a primer plano ya había una escritura en vuelo, el GET va ahora.
    if (!this.errorGuardar && this.requiereGet && this.verif === 'ok') await this.verificar()
    // Lo escrito mientras volaba sale ya, con lo último (no se espera otro segundo).
    if (!this.errorGuardar && this.puedeEnviar() && this.sucio()) await this.enviar()
    this.revisarVida()
    this.notificar()
  }

  private async falloDeEscritura(e: unknown) {
    const status = estadoDe(e)
    if (status === 401) {
      this.terminal = 'sesionPerdida'
      return
    }
    if (status === 404) {
      this.terminal = 'noExiste'
      return
    }
    // Un rechazo definitivo del servidor (400) no se aplicó: no hay nada sin confirmar.
    if (status === 400) this.sinConfirmar = null
    if (status === 400 && !this.reintento400 && this.base) {
      // Lo más probable: el proyecto u objetivo ligado se borró en otro lado. Se pide la idea fresca y se reintenta UNA vez.
      this.reintento400 = true
      const antes = camposDe(this.base)
      try {
        this.aplicarFresca(await this.d.api.getIdea(this.idN), antes)
        return
      } catch {
        // Sin la fresca no hay con qué reintentar: se muestra el error original.
      }
    }
    this.errorGuardar = mensajeDe(e)
    // Corte de red o 5xx: el servidor pudo aplicar el PUT igual. Antes de otro PUT hace falta un GET fresco.
    if (status !== 400) this.requiereGet = true
  }

  /** Cancela la espera y envía todo lo pendiente (y espera a lo que ya volaba). `false` si algo quedó sin guardar. */
  vaciar(): Promise<boolean> {
    return this.vaciarInterno()
  }

  private async vaciarInterno(): Promise<boolean> {
    this.vaciando++
    try {
      if (this.timer) clearTimeout(this.timer)
      this.timer = null
      for (let i = 0; i < 8; i++) {
        if (this.getEnCurso) await this.getEnCurso
        if (this.enVuelo) await this.enVuelo
        if (this.terminal) return this.terminal === 'cerrado'
        if (this.idActual === null) {
          // Idea nueva (p. ej. «Salir» o «Actualizar»): se crea con lo que haya, con título derivado si falta.
          if (!this.hayContenido()) return true
          await this.enviar(true)
          if (this.errorGuardar) return false
          continue
        }
        if (this.conflicto || !this.base || !this.local) return false
        if (!this.sucio()) return true
        if (this.verif !== 'ok') return false
        if (this.requiereGet) {
          await this.verificar()
          continue
        }
        await this.enviar()
        if (this.errorGuardar) return false
      }
      return !this.sucio()
    } finally {
      this.vaciando--
      this.notificar()
    }
  }

  // --- Acciones que reemplazan estado (concluir, reabrir, borrar, guardar como nueva) ------------

  /**
   * Concluir o reabrir: primero se guarda todo lo pendiente (para que un PUT tardío no pise la conclusión ni el
   * vínculo), se bloquean los envíos mientras la acción vuela y después la respuesta pasa a ser la base.
   */
  accionIdea(fn: () => Promise<Idea>): Promise<ResultadoAccion<Idea>> {
    return this.ejecutar(fn, true, (idea) => {
      const antes = this.local
      this.base = idea
      this.ultimaRespuesta = Date.now()
      this.reintento400 = false
      // La conclusión del servidor se refleja salvo que la persona la haya tocado mientras volaba.
      if (this.local && antes && this.local.conclusion === antes.conclusion) this.local = { ...this.local, conclusion: idea.conclusion ?? '' }
      this.d.alGuardar(idea, this.pantallas === 0)
      this.persistir()
    })
  }

  /** Borrar: cancela lo pendiente (no tiene sentido guardar lo que se va a borrar) y elimina el borrador. */
  borrar(fn: () => Promise<void>): Promise<ResultadoAccion<void>> {
    return this.ejecutar(fn, false, () => {
      this.terminal = 'cerrado'
      this.d.borrarBorrador()
      this.d.alBorrar(this.idN, this.pantallas === 0)
    })
  }

  private async ejecutar<T>(fn: () => Promise<T>, guardarAntes: boolean, alExito: (valor: T) => void): Promise<ResultadoAccion<T>> {
    if (!this.base || !this.local || this.terminal || this.conflicto || this.pausas > 0) {
      return { ok: false, motivo: 'bloqueada', mensaje: 'Ahora no se puede hacer esto.' }
    }
    this.pausas++
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.escrituras++
    this.notificar()
    try {
      if (guardarAntes) {
        if (!(await this.vaciarInterno())) {
          return { ok: false, motivo: 'sin-guardar', mensaje: this.errorGuardar ?? 'Primero hay que guardar tus cambios.' }
        }
      } else {
        if (this.getEnCurso) await this.getEnCurso
        if (this.enVuelo) await this.enVuelo
      }
      let valor: T
      try {
        valor = await fn()
      } catch (e) {
        const status = estadoDe(e)
        if (status === 401) this.terminal = 'sesionPerdida'
        else if (status === 404) this.terminal = 'noExiste'
        return { ok: false, motivo: 'error', mensaje: mensajeDe(e), error: e }
      }
      alExito(valor)
      return { ok: true, valor }
    } finally {
      this.pausas--
      this.escrituras++
      if (this.terminal === null) this.programar()
      this.notificar()
      this.revalidarSiHaceFalta()
      this.revisarVida()
    }
  }

  /**
   * Tras un 404: crea una idea nueva con lo escrito (sin vínculo). Devuelve la idea creada, o `null` si falló.
   * Un solo POST a la vez: mientras vuela, `terminal` sigue en 'noExiste', así que otra llamada (doble clic) recibe la
   * misma promesa. Se libera al terminar, también si falla, para poder reintentar.
   */
  guardarComoNueva(): Promise<Idea | null> {
    if (this.creandoCopia) return this.creandoCopia
    if (this.terminal !== 'noExiste' || !this.local) return Promise.resolve(null)
    const l = this.local
    const titulo = tituloValido(l.titulo) ? l.titulo.trim() : this.base && tituloValido(this.base.titulo) ? this.base.titulo : tituloDerivado(l.descripcion)
    const cuerpo: IdeaRequest = {
      titulo,
      descripcion: l.descripcion.trim() === '' ? null : l.descripcion,
      proyectoId: null,
      objetivoId: null,
      conclusion: l.conclusion.trim() === '' ? null : l.conclusion.trim(),
    }
    // Arranca en una microtarea: aunque `crearIdea` fallara de forma síncrona, el `finally` corre después de guardar `p`.
    const p = Promise.resolve().then(async () => {
      try {
        const idea = await this.d.api.crearIdea(cuerpo)
        this.terminal = 'cerrado'
        this.errorGuardar = null
        this.d.borrarBorrador()
        this.d.alGuardar(idea, this.pantallas === 0)
        return idea
      } catch (e) {
        this.errorGuardar = mensajeDe(e)
        return null
      } finally {
        this.creandoCopia = null
        this.notificar()
      }
    })
    this.creandoCopia = p
    this.notificar()
    return p
  }

  // --- Borrador local ----------------------------------------------------------------------------

  /**
   * Mantiene el borrador al día: se borra solo cuando lo escrito ya coincide con lo que el servidor confirmó; mientras
   * haya diferencias se escribe (con una espera corta al teclear, o ya cuando se pide `ya`).
   */
  private persistir(ya = false): void {
    if (this.timerBorrador) clearTimeout(this.timerBorrador)
    this.timerBorrador = null
    if (!this.local) return
    if (this.terminal === 'cerrado') {
      this.d.borrarBorrador()
      return
    }
    if (this.idActual === null && !this.hayContenido()) {
      // Una hoja nueva vacía no deja borrador.
      this.d.borrarBorrador()
      return
    }
    if (this.base && !this.sucio() && !this.conflicto) {
      this.d.borrarBorrador()
      this.sinCopia = false
      return
    }
    const escribir = () => {
      this.timerBorrador = null
      const base = this.ancestro ?? (this.base ? camposDe(this.base) : this.idActual === null ? CAMPOS_VACIOS : null)
      if (!base || !this.local) return
      const ok = this.d.escribirBorrador(base, this.local, this.sinConfirmar, this.idActual === null ? this.intento : null)
      if (this.sinCopia === ok) {
        this.sinCopia = !ok
        this.notificar()
      }
    }
    if (ya) escribir()
    else this.timerBorrador = setTimeout(escribir, this.d.borradorMs ?? ESPERA_BORRADOR_MS)
  }
}

// --- Registro --------------------------------------------------------------------------------------

const registro = new Map<string, Autoguardado>()

/** El controlador de esa idea de ese usuario: el que ya existe (aunque la pantalla se haya ido) o uno nuevo. */
export function obtenerAutoguardado(usuarioId: number, id: number, crearDependencias: () => Dependencias): Autoguardado {
  const clave = `${usuarioId}:${id}`
  const existente = registro.get(clave)
  if (existente) return existente
  const nuevo: Autoguardado = new Autoguardado(id, crearDependencias(), {
    alta: () => {
      registro.set(clave, nuevo)
    },
    baja: () => {
      if (registro.get(clave) === nuevo) registro.delete(clave)
    },
  })
  registro.set(clave, nuevo)
  return nuevo
}

/**
 * El controlador de una idea NUEVA (aún sin id). No entra al registro hasta que una pantalla se conecta (StrictMode crea
 * dos y descarta uno sin conectarlo). Al crearse la idea pasa a registrarse con su id, así que `controladorVivo` lo
 * encuentra y las acciones de la lista esperan a su guardado. Mientras esté en el registro, su borrador no se ofrece
 * como «sin guardar» (A1: puede haber un POST en vuelo).
 */
export function crearAutoguardadoNuevo(usuarioId: number, token: string, dependencias: Dependencias): Autoguardado {
  let clave = `${usuarioId}:nueva:${token}`
  const nuevo: Autoguardado = new Autoguardado(null, dependencias, {
    alta: () => {
      registro.set(clave, nuevo)
      avisarBorradores()
    },
    baja: () => {
      if (registro.get(clave) === nuevo) registro.delete(clave)
      avisarBorradores()
    },
    mover: (id) => {
      if (registro.get(clave) === nuevo) registro.delete(clave)
      clave = `${usuarioId}:${id}`
      registro.set(clave, nuevo)
      avisarBorradores()
    },
  })
  return nuevo
}

/** ¿Hay un controlador vivo (pantalla abierta, POST en vuelo o algo por enviar) para esa idea nueva? */
export function nuevaEnMarcha(usuarioId: number, token: string): boolean {
  return registro.has(`${usuarioId}:nueva:${token}`)
}

/** El controlador vivo de esa idea (con la pantalla abierta o con algo en marcha), si lo hay. */
export function controladorVivo(usuarioId: number, id: number): Autoguardado | undefined {
  return registro.get(`${usuarioId}:${id}`)
}

/** Solo para tests: vacía el registro entre casos. */
export function olvidarAutoguardados(): void {
  registro.clear()
}
