export type Rol = 'gerente' | 'operativo'

/** Lo que el gerente puede encender o apagar a cada operativo (perfil.permisos). */
export type Permiso = 'comandas' | 'registro' | 'tablero' | 'pedido' | 'catalogos'

export const PERMISOS: { permiso: Permiso; nombre: string; descripcion: string }[] = [
  { permiso: 'comandas', nombre: 'Comandas', descripcion: 'Abrir mesas, marcar "Listo" y cerrar.' },
  {
    permiso: 'registro',
    nombre: 'Registro de inventario',
    descripcion: 'Anotar recepciones, consumos, mermas y entregas que llegan.',
  },
  { permiso: 'tablero', nombre: 'Tablero', descripcion: 'Ver los indicadores del restaurante.' },
  { permiso: 'pedido', nombre: 'Pedido sugerido', descripcion: 'Ver el pedido del lunes y confirmarlo.' },
  { permiso: 'catalogos', nombre: 'Editar catálogos', descripcion: 'Agregar y cambiar insumos y proveedores.' },
]

/** Los que tiene un operativo recién creado (igual que el valor por defecto en la base). */
export const PERMISOS_INICIALES: Permiso[] = ['comandas', 'registro']

export interface Perfil {
  id: string
  nombre: string
  rol: Rol
  permisos: Permiso[]
  creado_en: string
}

export const NOMBRE_ROL: Record<Rol, string> = {
  gerente: 'Gerente',
  operativo: 'Operativo',
}

export interface Proveedor {
  id: number
  nombre: string
  lead_time_dias: number
  contacto: string | null
  activo: boolean
}

export type Unidad = 'kg' | 'l' | 'ud'

export const NOMBRE_UNIDAD: Record<Unidad, string> = {
  kg: 'Kilogramos (kg)',
  l: 'Litros (l)',
  ud: 'Unidades (ud)',
}

export interface Existencia {
  insumo_id: number
  existencia: number
  existencia_caducada: number
  lotes_con_stock: number
  proxima_caducidad: string | null
  dias_a_caducidad: number | null
  bajo_minimo: boolean
}

export type TipoMovimiento = 'ENTRADA' | 'CONSUMO' | 'MERMA'

export const NOMBRE_TIPO: Record<TipoMovimiento, string> = {
  ENTRADA: 'Recepción',
  CONSUMO: 'Consumo',
  MERMA: 'Merma',
}

export interface Movimiento {
  id: number
  insumo_id: number
  lote_id: number | null
  tipo: TipoMovimiento
  cantidad: number
  motivo: string | null
  fecha: string
  usuario_id: string | null
}

export type Severidad = 'BAJA' | 'MEDIA' | 'ALTA'
export type EstadoAlerta = 'ABIERTA' | 'ATENDIDA' | 'SUPRIMIDA'

export interface Alerta {
  id: number
  regla_id: number
  tipo: string
  entidad_tipo: 'lote' | 'insumo' | 'proveedor' | 'comanda' | 'cocina'
  entidad_id: number
  valor: number | null
  umbral: number | null
  severidad: Severidad
  estado: EstadoAlerta
  mensaje: string
  creada_en: string
  atendida_por: string | null
  atendida_en: string | null
  accion_tomada: string | null
}

export const NOMBRE_TIPO_ALERTA: Record<string, string> = {
  CADUCIDAD: 'Caducidad próxima',
  FALTANTE: 'Riesgo de faltante',
  PROVEEDOR: 'Proveedor poco confiable',
  FALTANTE_CRITICO: 'Faltante crítico',
  SOBRESTOCK: 'Sobrestock',
  SOBRECOMPRA: 'Sobrecompra',
  SERVICIO_LENTO: 'Servicio lento',
  SATURACION_COCINA: 'Saturación de cocina',
}

/** Fila de la tabla regla: reglas del motor y parámetros que ajusta el gerente. */
export interface Regla {
  id: number
  codigo: string
  nombre: string
  tipo: 'BASE' | 'ENCADENADA' | 'PARAMETRO'
  umbral: number | null
  severidad_base: Severidad | null
  ventana_supresion_min: number
  activa: boolean
}

export interface ResumenMotor {
  iteraciones: number
  hechos_nuevos: number
  hechos_retractados: number
  hechos_vigentes: number
  alertas_emitidas: number
  alertas_suprimidas: number
  mermas_automaticas: number
  activaciones: { iteracion: number; regla: string; entidad: string; severidad: Severidad }[]
}

// --- Tablero (vistas de indicadores) -----------------------------------------

export interface Cobertura {
  insumo_id: number
  nombre: string
  unidad: Unidad
  activo: boolean
  existencia: number
  cpd: number
  dc: number | null
  dias_hasta_reposicion: number
  riesgo_faltante: boolean
}

export interface RiesgoMerma {
  lote_id: number
  insumo_id: number
  cantidad_actual: number
  drc: number
  qr: number
}

export interface KpiSuministro {
  nivel: 'insumo' | 'proveedor'
  insumo_id: number | null
  proveedor_id: number | null
  nombre: string
  consumo: number | null
  merma: number | null
  rotacion: number | null
  pct_merma: number | null
  entregas_totales: number | null
  entregas_ok: number | null
  tcp: number | null
}

export interface KpiServicio {
  franja: string
  evaluada: boolean
  comandas: number
  prom_preparacion_min: number | null
  prom_total_min: number | null
  uf_preparacion_min: number | null
  uf_total_min: number | null
}

// --- Comandas -----------------------------------------------------------------

export interface ComandaAbierta {
  id: number
  mesa: string
  comensales: number
  t_apertura: string
  t_listo: string | null
  franja: string | null
  servicio_en_curso: boolean
  minutos_preparacion: number
  uf_preparacion_min: number | null
  lenta: boolean
}

export interface PedidoSugerido {
  insumo_id: number
  nombre: string
  unidad: Unidad
  proveedor_id: number | null
  proveedor: string | null
  cpd: number
  existencia: number
  lead_time_dias: number
  r_dias: number
  np: number
  q: number
}

export interface Insumo {
  id: number
  nombre: string
  unidad: Unidad
  categoria: string
  proveedor_id: number | null
  dias_alerta_caducidad: number
  vida_util_dias: number
  stock_minimo: number
  activo: boolean
}
