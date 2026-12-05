import { useState, type FormEvent } from 'react'
import { PencilIcon } from 'lucide-react'
import { Campo, ErrorFormulario, EstadoDatos } from '@/components/formulario'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useConsulta } from '@/hooks/use-consulta'
import { mensajeDeError } from '@/lib/errores'
import { formatoNumero } from '@/lib/formato'
import { supabase } from '@/lib/supabase'
import type { Regla } from '@/lib/tipos'

/**
 * Reglas y umbrales (RF-08): el gerente decide cuándo avisa el sistema sin
 * tocar el código. Los valores viven en la tabla regla; la base sólo deja
 * cambiar umbral, ventana de supresión y si la regla está activa, y sólo al
 * gerente (RLS).
 */

interface InfoUmbral {
  etiqueta: string
  unidad: string
  ayuda: string
  min: number
  max?: number
  paso: number
}

interface InfoRegla {
  vigila: string
  /** Sin umbral editable: la regla usa valores de cada insumo o calculados. */
  umbral?: InfoUmbral
  nota?: string
}

const INFO_REGLA: Record<string, InfoRegla> = {
  R1: {
    vigila: 'Lotes que caducan en menos días que el aviso de su insumo.',
    nota: 'Los días de aviso se ajustan en cada insumo, en Catálogos.',
  },
  R2: {
    vigila: 'Insumos que se acabarán antes de que llegue el próximo pedido.',
    nota: 'Se calcula con el consumo diario, el día de pedido y el plazo de cada proveedor.',
  },
  R3: {
    vigila: 'Proveedores que entregan completo y a tiempo menos que el mínimo.',
    umbral: {
      etiqueta: 'Cumplimiento mínimo',
      unidad: '%',
      ayuda: 'Por debajo de este porcentaje de entregas conformes, el proveedor se considera poco confiable.',
      min: 1,
      max: 100,
      paso: 1,
    },
  },
  R4: {
    vigila: 'Faltante de un insumo cuyo proveedor es poco confiable (R2 + R3).',
    nota: 'Regla encadenada: se activa con los hechos de R2 y R3.',
  },
  R5: {
    vigila: 'Insumos con existencia para más tiempo que varias veces su vida útil.',
    umbral: {
      etiqueta: 'Veces la vida útil',
      unidad: '×',
      ayuda: 'Hay sobrestock cuando los días de cobertura superan este número de veces la vida útil del insumo.',
      min: 1,
      paso: 0.5,
    },
  },
  R6: {
    vigila: 'Lote por caducar de un insumo en sobrestock: compra excesiva (R1 + R5).',
    nota: 'Regla encadenada: se activa con los hechos de R1 y R5.',
  },
  R7: {
    vigila: 'Comandas que llevan en cocina más que lo normal en su franja.',
    nota: 'El límite (Uf) es el percentil 85 de los tiempos de la franja; se recalcula solo.',
  },
  R8: {
    vigila: 'Comandas en preparación al mismo tiempo que alcanzan la capacidad de la cocina.',
    umbral: {
      etiqueta: 'Capacidad de la cocina (K)',
      unidad: 'comandas',
      ayuda: 'Cuántas comandas puede preparar la cocina a la vez. Al llegar a este número se avisa.',
      min: 1,
      paso: 1,
    },
  },
}

const INFO_PARAMETRO: Record<string, InfoUmbral> = {
  FRANJA_ALMUERZO_INICIO: { etiqueta: 'Almuerzo: inicio', unidad: 'h', ayuda: 'Hora de Madeira. 12,5 = 12:30.', min: 0, max: 24, paso: 0.5 },
  FRANJA_ALMUERZO_FIN: { etiqueta: 'Almuerzo: fin', unidad: 'h', ayuda: 'Hora de Madeira. 16 = 16:00.', min: 0, max: 24, paso: 0.5 },
  FRANJA_CENA_INICIO: { etiqueta: 'Cena: inicio', unidad: 'h', ayuda: 'Hora de Madeira. 19 = 19:00.', min: 0, max: 24, paso: 0.5 },
  FRANJA_CENA_FIN: { etiqueta: 'Cena: fin', unidad: 'h', ayuda: 'Hora de Madeira. 23 = 23:00.', min: 0, max: 24, paso: 0.5 },
  SERVICIO_MUESTRA_MIN: {
    etiqueta: 'Comandas mínimas para calcular Uf',
    unidad: 'comandas',
    ayuda: 'Con menos comandas en la franja, el límite de servicio lento no es fiable y no se avisa.',
    min: 1,
    paso: 1,
  },
}

const NIVEL: Record<string, string> = { BASE: 'Nivel 1', ENCADENADA: 'Nivel 2' }

function ventanaLegible(min: number) {
  if (min === 0) return 'Sin espera'
  if (min % 1440 === 0) return `${min / 1440} ${min === 1440 ? 'día' : 'días'}`
  if (min % 60 === 0) return `${min / 60} h`
  return `${min} min`
}

export function PaginaReglas() {
  const [editando, setEditando] = useState<Regla | null>(null)
  const { datos, cargando, error, desdeCopia, recargar } = useConsulta<Regla[]>('reglas', () =>
    supabase
      .from('regla')
      .select('id, codigo, nombre, tipo, umbral, severidad_base, ventana_supresion_min, activa')
      .order('id'),
  )
  const reglas = (datos ?? []).filter((r) => r.tipo !== 'PARAMETRO' && INFO_REGLA[r.codigo])
  const parametros = (datos ?? []).filter((r) => r.tipo === 'PARAMETRO' && INFO_PARAMETRO[r.codigo])

  return (
    <div className="flex flex-col gap-6">
      <EstadoDatos error={error} desdeCopia={desdeCopia} />

      <Card>
        <CardHeader>
          <CardTitle>Reglas del motor</CardTitle>
          <CardDescription>
            Cuándo genera alertas el sistema. Las de nivel 2 combinan lo que deducen las de nivel 1.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Regla</TableHead>
                <TableHead>Qué vigila</TableHead>
                <TableHead className="text-right">Umbral</TableHead>
                <TableHead>No repetir durante</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="w-0" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {reglas.map((r) => {
                const info = INFO_REGLA[r.codigo]
                return (
                  <TableRow key={r.id} className={r.activa ? '' : 'text-muted-foreground'}>
                    <TableCell className="font-medium">
                      {r.codigo} · {r.nombre}
                      <span className="block text-xs font-normal text-muted-foreground">
                        {NIVEL[r.tipo] ?? r.tipo}
                      </span>
                    </TableCell>
                    <TableCell className="max-w-xs whitespace-normal text-sm">{info.vigila}</TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {info.umbral && r.umbral !== null
                        ? `${formatoNumero(r.umbral, 1)} ${info.umbral.unidad}`
                        : '—'}
                    </TableCell>
                    <TableCell>{ventanaLegible(r.ventana_supresion_min)}</TableCell>
                    <TableCell>
                      <Badge variant={r.activa ? 'secondary' : 'outline'}>
                        {r.activa ? 'Activa' : 'Apagada'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Ajustar ${r.codigo}`}
                        onClick={() => setEditando(r)}
                      >
                        <PencilIcon />
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })}
              {!cargando && reglas.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground">
                    No se pudieron leer las reglas.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Servicio</CardTitle>
          <CardDescription>
            Franjas en las que se vigilan los tiempos de cocina y muestra mínima para el límite de
            servicio lento.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Parámetro</TableHead>
                <TableHead className="text-right">Valor</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="w-0" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {parametros.map((p) => {
                const info = INFO_PARAMETRO[p.codigo]
                return (
                  <TableRow key={p.id} className={p.activa ? '' : 'text-muted-foreground'}>
                    <TableCell className="font-medium">{info.etiqueta}</TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {p.umbral !== null ? `${formatoNumero(p.umbral, 1)} ${info.unidad}` : '—'}
                    </TableCell>
                    <TableCell>
                      <Badge variant={p.activa ? 'secondary' : 'outline'}>
                        {p.activa ? 'Activo' : 'Apagado'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Ajustar ${info.etiqueta}`}
                        onClick={() => setEditando(p)}
                      >
                        <PencilIcon />
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {editando && (
        <FormularioRegla
          regla={editando}
          onCerrar={() => setEditando(null)}
          onGuardado={() => {
            setEditando(null)
            void recargar()
          }}
        />
      )}
    </div>
  )
}

function FormularioRegla({
  regla,
  onCerrar,
  onGuardado,
}: {
  regla: Regla
  onCerrar: () => void
  onGuardado: () => void
}) {
  const esParametro = regla.tipo === 'PARAMETRO'
  const info = esParametro ? undefined : INFO_REGLA[regla.codigo]
  const umbral = esParametro ? INFO_PARAMETRO[regla.codigo] : info?.umbral
  const [valor, setValor] = useState(regla.umbral !== null ? String(regla.umbral) : '')
  const [ventana, setVentana] = useState(String(regla.ventana_supresion_min))
  const [activa, setActiva] = useState(regla.activa)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function guardar(evento: FormEvent) {
    evento.preventDefault()
    setGuardando(true)
    setError(null)
    const cambios: { umbral?: number; ventana_supresion_min?: number; activa: boolean } = { activa }
    if (umbral) cambios.umbral = Number(valor)
    if (!esParametro) cambios.ventana_supresion_min = Number(ventana)
    const { error } = await supabase.from('regla').update(cambios).eq('id', regla.id)
    setGuardando(false)
    if (error) setError(mensajeDeError(error))
    else onGuardado()
  }

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && onCerrar()}>
      <DialogContent>
        <form onSubmit={guardar} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>
              {esParametro ? umbral?.etiqueta : `${regla.codigo} · ${regla.nombre}`}
            </DialogTitle>
            <DialogDescription>{esParametro ? umbral?.ayuda : info?.vigila}</DialogDescription>
          </DialogHeader>

          {umbral && (
            <Campo
              id="regla-umbral"
              etiqueta={`${umbral.etiqueta} (${umbral.unidad})`}
              ayuda={esParametro ? undefined : umbral.ayuda}
            >
              <Input
                id="regla-umbral"
                type="number"
                inputMode="decimal"
                required
                autoFocus
                min={umbral.min}
                max={umbral.max}
                step={umbral.paso}
                value={valor}
                onChange={(e) => setValor(e.target.value)}
              />
            </Campo>
          )}
          {!umbral && info?.nota && <p className="text-sm text-muted-foreground">{info.nota}</p>}

          {!esParametro && (
            <Campo
              id="regla-ventana"
              etiqueta="No repetir la misma alerta durante (minutos)"
              ayuda="Ventana de supresión: 1440 = un día, 60 = una hora."
            >
              <Input
                id="regla-ventana"
                type="number"
                inputMode="numeric"
                required
                min={0}
                step={1}
                value={ventana}
                onChange={(e) => setVentana(e.target.value)}
              />
            </Campo>
          )}

          <Label className="flex items-center gap-3 font-normal">
            <Switch checked={activa} onCheckedChange={(v) => setActiva(v)} />
            {esParametro ? 'Franja o parámetro activo' : 'Regla activa'}
          </Label>

          <ErrorFormulario error={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCerrar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
