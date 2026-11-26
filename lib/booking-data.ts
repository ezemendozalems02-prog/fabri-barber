// ------------------------------------------------------------------
// Reglas de negocio del sistema de turnos.
// La disponibilidad depende del servicio elegido: días, horario y
// duración vienen del propio Service (cargado desde Supabase — ver
// components/catalog-provider.tsx), no de reglas fijas en este archivo.
// ------------------------------------------------------------------

import { DEFAULT_DEPOSIT_PERCENT, type Service } from './site-data'

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

export function minutesToTime(minutes: number): string {
  const h = Math.floor(minutes / 60)
    .toString()
    .padStart(2, '0')
  const m = (minutes % 60).toString().padStart(2, '0')
  return `${h}:${m}`
}

// ------------------------------------------------------------------
// Reservas de fiestas: 24 y 31 de diciembre, de 06:00 a 18:00, turnos de
// 40 min, sin corte de almuerzo. Es un servicio más ('fiesta') en la tabla
// servicios, así el turno queda en la base como cualquier otro.
// ------------------------------------------------------------------
export const FIESTA_SERVICE_ID = 'fiesta'
export const FIESTA_DATES = ['12-24', '12-31'] as const // MM-DD
export const FIESTA_START = '06:00'
export const FIESTA_END = '18:00'
export const FIESTA_SLOT_MINUTES = 40

/** true si la fecha (Date local o 'YYYY-MM-DD') es 24 o 31 de diciembre. */
export function isFiestaDate(date: Date | string): boolean {
  const key =
    typeof date === 'string'
      ? date.slice(5, 10)
      : `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  return (FIESTA_DATES as readonly string[]).includes(key)
}

/** Próximas fechas de fiesta (hoy incluido). */
export function upcomingFiestaDates(): Date[] {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const out: Date[] = []
  for (const year of [today.getFullYear(), today.getFullYear() + 1]) {
    for (const md of FIESTA_DATES) {
      const [m, d] = md.split('-').map(Number)
      const date = new Date(year, m - 1, d)
      if (date >= today) out.push(date)
    }
  }
  return out.slice(0, FIESTA_DATES.length)
}

/** true si la fecha corresponde a un día habilitado para el servicio (y no es pasado). */
export function isDateAllowed(service: Service, date: Date): boolean {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const target = new Date(date)
  target.setHours(0, 0, 0, 0)
  if (target < today) return false
  // 24 y 31/12 solo se atiende por reservas de fiestas, y estas solo en esas fechas.
  if (isFiestaDate(target) !== (service.id === FIESTA_SERVICE_ID)) return false
  if (service.id === FIESTA_SERVICE_ID) return true
  return service.diasDisponibles.includes(target.getDay())
}

export type OccupiedRange = { start: number; end: number }

const SLOT_STEP = 40 // minutos, grilla de selección de horarios
const BREAK_START = '13:20'
const BREAK_END = '14:00'

/**
 * Genera los horarios disponibles para un servicio en una fecha dada.
 * Un horario es válido si:
 *  - el día está habilitado para el servicio
 *  - el turno completo (inicio + duración) entra dentro del horario del servicio
 *  - el turno completo no se superpone con el corte de 13:00 a 14:00
 *  - el turno completo no se superpone con ningún turno ya ocupado ese día
 */
export function generateAvailableSlots(
  service: Service,
  date: Date,
  occupied: OccupiedRange[] = [],
): string[] {
  if (!isDateAllowed(service, date)) return []

  const fiesta = service.id === FIESTA_SERVICE_ID
  const duration = fiesta ? FIESTA_SLOT_MINUTES : service.duration
  const start = timeToMinutes(fiesta ? FIESTA_START : service.horaInicio)
  const end = timeToMinutes(fiesta ? FIESTA_END : service.horaFin)
  // Fiestas: sin corte de almuerzo (rango vacío).
  const breakStart = fiesta ? 0 : timeToMinutes(BREAK_START)
  const breakEnd = fiesta ? 0 : timeToMinutes(BREAK_END)

  const slots: string[] = []

  for (let t = start; t + duration <= end; t += SLOT_STEP) {
    const slotEnd = t + duration
    const overlapsBreak = t < breakEnd && slotEnd > breakStart
    if (overlapsBreak) continue

    const overlapsOccupied = occupied.some((r) => t < r.end && slotEnd > r.start)
    if (overlapsOccupied) continue

    slots.push(minutesToTime(t))
  }

  return slots
}

export function calcDeposit(price: number, percent: number = DEFAULT_DEPOSIT_PERCENT) {
  const deposit = Math.round((price * percent) / 100)
  const balance = price - deposit
  return { percent, deposit, balance }
}

export function formatPrice(value: number) {
  return `$${value.toLocaleString('es-AR')}`
}

export function formatDateLong(date: Date) {
  return date.toLocaleDateString('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}
