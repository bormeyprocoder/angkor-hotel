import { Router } from 'express'
import { hotelDateString, monthStart } from '../lib/hotel-date.js'
import { withOccupantGenders } from '../lib/occupant-genders.js'
import { BookingStatus, CleaningStatus, RoomStatus, TransactionType, type RoomStatus as RoomStatusType } from '../lib/enums.js'
import { prisma } from '../lib/prisma.js'
import { allowRoles, requireAuth, type AuthUser } from '../middleware/auth.js'

export const dashboardRouter = Router()

dashboardRouter.get('/', requireAuth, allowRoles('ADMIN', 'HOTEL_MANAGER', 'RECEPTIONIST', 'HOUSEKEEPING', 'FINANCE'), async (_request, response) => {
  const user = response.locals.user as AuthUser
  const today = new Date(`${hotelDateString()}T00:00:00.000Z`)
  const tomorrow = new Date(today.getTime() + 86_400_000)
  const startOfMonth = monthStart(new Date())
  const canViewFinance = ['ADMIN', 'HOTEL_MANAGER', 'FINANCE'].includes(user.role)
  const canViewGuestDetails = ['ADMIN', 'HOTEL_MANAGER', 'RECEPTIONIST'].includes(user.role)
  const activityEntities = user.role === 'HOUSEKEEPING'
    ? ['cleaning_task', 'room']
    : user.role === 'FINANCE'
      ? ['transaction', 'booking']
      : user.role === 'RECEPTIONIST'
        ? ['booking', 'room', 'review']
        : undefined

  const [
    rooms,
    currentBookings,
    checkInsToday,
    checkOutsToday,
    allBookingsCount,
    monthTransactions,
    recentBookings,
    recentActivity,
    chartTransactions,
    openCleaningTasks,
  ] = await Promise.all([
    prisma.room.findMany({ where: { active: true }, select: { id: true, status: true } }),
    prisma.booking.findMany({
      where: {
        status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN] },
        checkIn: { lt: tomorrow },
        checkOut: { gt: today },
      },
      select: { roomId: true, status: true },
    }),
    prisma.booking.count({
      where: { checkIn: { gte: today, lt: tomorrow }, status: { not: BookingStatus.CANCELLED } },
    }),
    prisma.booking.count({
      where: { checkOut: { gte: today, lt: tomorrow }, status: BookingStatus.CHECKED_IN },
    }),
    prisma.booking.count(),
    canViewFinance
      ? prisma.transaction.findMany({
          where: { occurredAt: { gte: startOfMonth } },
          select: { type: true, amount: true },
        })
      : Promise.resolve([]),
    canViewGuestDetails
      ? prisma.booking.findMany({
      take: 8,
      orderBy: { createdAt: 'desc' },
      include: { room: { select: { number: true } } },
        })
      : Promise.resolve([]),
    activityEntities
      ? prisma.auditEvent.findMany({
          where: { entity: { in: activityEntities } },
          take: 8,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            action: true,
            entity: true,
            createdAt: true,
            user: { select: { fullName: true } },
          },
        })
      : prisma.auditEvent.findMany({
          take: 8,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            action: true,
            entity: true,
            createdAt: true,
            user: { select: { fullName: true } },
          },
        }),
    canViewFinance
      ? prisma.transaction.findMany({
          where: { occurredAt: { gte: new Date(today.getTime() - 180 * 86_400_000) } },
          select: { type: true, amount: true, occurredAt: true },
        })
      : Promise.resolve([]),
    prisma.cleaningTask.count({
      where: user.role === 'HOUSEKEEPING'
        ? {
            status: { not: CleaningStatus.COMPLETED },
            OR: [{ assignedToId: user.id }, { assignedToId: null, status: CleaningStatus.PENDING }],
          }
        : { status: { not: CleaningStatus.COMPLETED } },
    }),
  ])

  const countStatus = (status: RoomStatusType) => rooms.filter((room) => room.status === status).length
  const occupiedRoomIds = new Set(
    currentBookings.filter((booking) => booking.status === BookingStatus.CHECKED_IN).map((booking) => booking.roomId),
  )
  const reservedRoomIds = new Set(
    currentBookings
      .filter((booking) => booking.status === BookingStatus.PENDING || booking.status === BookingStatus.CONFIRMED)
      .map((booking) => booking.roomId),
  )
  const blockedRoomIds = new Set([
    ...occupiedRoomIds,
    ...reservedRoomIds,
    ...rooms.filter((room) => room.status !== RoomStatus.AVAILABLE).map((room) => room.id),
  ])
  const occupied = occupiedRoomIds.size
  const reserved = reservedRoomIds.size
  const income = monthTransactions
    .filter((entry) => entry.type === TransactionType.INCOME)
    .reduce((total, entry) => total + Number(entry.amount), 0)
  const expenses = monthTransactions
    .filter((entry) => entry.type === TransactionType.EXPENSE)
    .reduce((total, entry) => total + Number(entry.amount), 0)

  const chartByMonth = new Map<string, { income: number; expenses: number }>()
  const thisMonth = new Date(`${hotelDateString().slice(0, 7)}-01T00:00:00.000Z`)
  for (let offset = 5; offset >= 0; offset -= 1) {
    const date = new Date(thisMonth)
    date.setUTCMonth(date.getUTCMonth() - offset)
    const key = hotelDateString(date).slice(0, 7)
    chartByMonth.set(key, { income: 0, expenses: 0 })
  }
  for (const transaction of chartTransactions) {
    const key = hotelDateString(transaction.occurredAt).slice(0, 7)
    const month = chartByMonth.get(key)
    if (month) {
      if (transaction.type === TransactionType.INCOME) month.income += Number(transaction.amount)
      else month.expenses += Number(transaction.amount)
    }
  }

  response.json({
    rooms: {
      total: rooms.length,
      available: rooms.length - blockedRoomIds.size,
      cleaning: countStatus(RoomStatus.CLEANING),
      maintenance: countStatus(RoomStatus.MAINTENANCE),
      reserved,
      occupied,
    },
    guestsInHouse: occupied,
    checkInsToday,
    checkOutsToday,
    totalBookings: allBookingsCount,
    openCleaningTasks,
    finances: canViewFinance
      ? { monthIncome: income, monthExpenses: expenses, operatingSurplus: income - expenses }
      : null,
    revenueChart: [...chartByMonth.entries()].map(([month, totals]) => ({ month, ...totals })),
    recentBookings: recentBookings.map(withOccupantGenders),
    recentActivity,
  })
})
