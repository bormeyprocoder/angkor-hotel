import {
  Prisma,
} from '@prisma/client'
import { Router } from 'express'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { audit } from '../lib/audit.js'
import { nightsBetween, parseDate } from '../lib/dates.js'
import { BookingStatus, bookingStatuses, CleaningStatus, isBookingStatus, PaymentMethod, PaymentStatus, TransactionType, type BookingStatus as BookingStatusType } from '../lib/enums.js'
import { hotelDateString } from '../lib/hotel-date.js'
import { occupantCountMatches, occupantSelectionFields, withOccupantGenders } from '../lib/occupant-genders.js'
import { prisma } from '../lib/prisma.js'
import { allowRoles, optionalAuth, requireAuth, type AuthUser } from '../middleware/auth.js'

export const bookingsRouter = Router()
const guestSchema = z.object({
  roomId: z.string().min(1),
  guestName: z.string().trim().min(2).max(120),
  guestEmail: z.string().email().max(254).transform((email) => email.trim().toLowerCase()),
  guestPhone: z.string().trim().min(5).max(30),
  ...occupantSelectionFields,
  checkIn: z.string(),
  checkOut: z.string(),
  promotionCode: z.string().trim().min(3).max(24).transform((value) => value.toUpperCase()).optional(),
  specialNote: z.string().trim().max(1000).optional(),
}).superRefine((input, context) => {
  if (!occupantCountMatches(input)) {
    context.addIssue({
      code: 'custom',
      path: ['occupantGenders'],
      message: 'Choose a gender for each guest.',
    })
  }
})

function referenceCode() {
  return `ANK-${randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`
}

bookingsRouter.post('/', optionalAuth, async (request, response) => {
  const user = response.locals.user as AuthUser | undefined
  if (user && user.role !== 'CUSTOMER') {
    response.status(403).json({ error: 'Only customer accounts can place a guest booking.' })
    return
  }
  const input = guestSchema.parse(request.body)
  const checkIn = parseDate(input.checkIn)
  const checkOut = parseDate(input.checkOut)
  if (!checkIn || !checkOut || checkOut <= checkIn) {
    response.status(400).json({ error: 'Check-out must be after a valid check-in date.' })
    return
  }
  if (input.checkIn < hotelDateString()) {
    response.status(400).json({ error: 'Check-in date cannot be in the past.' })
    return
  }
  const nights = nightsBetween(checkIn, checkOut)
  if (nights > 90) {
    response.status(400).json({ error: 'A booking cannot be longer than 90 nights.' })
    return
  }

  const room = await prisma.room.findUnique({ where: { id: input.roomId } })
  if (!room || !room.active || room.status !== 'AVAILABLE') {
    response.status(404).json({ error: 'This room is not currently available for booking.' })
    return
  }
  if (input.occupants > room.capacity) {
    response.status(400).json({ error: `This room accommodates up to ${room.capacity} guests.` })
    return
  }
  const subtotal = room.pricePerNight.mul(nights)
  let discountAmount = new Prisma.Decimal(0)
  if (input.promotionCode) {
    const promotion = await prisma.promotion.findFirst({
      where: {
        code: input.promotionCode,
        active: true,
        startsAt: { lte: new Date() },
        endsAt: { gte: new Date() },
      },
    })
    if (!promotion) {
      response.status(400).json({ error: 'That promotion code is not valid or has expired.' })
      return
    }
    discountAmount = promotion.discountType === 'PERCENT'
      ? subtotal.mul(promotion.discountValue).div(100).toDecimalPlaces(2)
      : Prisma.Decimal.min(promotion.discountValue, subtotal)
  }
  const totalAmount = subtotal.minus(discountAmount)
  const { promotionCode, occupantGenders, ...bookingInput } = input
  try {
    const booking = await prisma.$transaction(
      async (transaction) => {
        const conflict = await transaction.booking.findFirst({
          where: {
            roomId: room.id,
            status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN] },
            checkIn: { lt: checkOut },
            checkOut: { gt: checkIn },
          },
        })
        if (conflict) throw new BookingConflictError()
        return transaction.booking.create({
          data: {
            ...bookingInput,
            occupantGenders: JSON.stringify(occupantGenders),
            customerId: user?.id,
            checkIn,
            checkOut,
            totalAmount,
            discountAmount,
            promoCode: promotionCode,
            reference: referenceCode(),
            payments: {
              create: { amount: totalAmount, method: PaymentMethod.CASH, status: PaymentStatus.PENDING },
            },
          },
          include: { room: true },
        })
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    )
    response.status(201).json({
      reference: booking.reference,
      status: booking.status,
      guestName: booking.guestName,
      room: booking.room.number,
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
      totalAmount: booking.totalAmount,
      paymentMethod: 'Cash at reception',
    })
  } catch (error) {
    if (error instanceof BookingConflictError || (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034')) {
      response.status(409).json({ error: 'That room was just booked for those dates. Please choose another room or dates.' })
      return
    }
    throw error
  }
})

class BookingConflictError extends Error {}

bookingsRouter.get('/mine', requireAuth, allowRoles('CUSTOMER'), async (_request, response) => {
  const user = response.locals.user as AuthUser
  const bookings = await prisma.booking.findMany({
    where: { customerId: user.id },
    include: { room: { select: { number: true, name: true } }, payments: true },
    orderBy: { checkIn: 'desc' },
  })
  response.json(bookings.map(withOccupantGenders))
})

bookingsRouter.get('/lookup', optionalAuth, async (request, response) => {
  const user = response.locals.user as AuthUser | undefined
  if (user && user.role !== 'CUSTOMER') {
    response.status(403).json({ error: 'Use the staff reservations dashboard to look up bookings.' })
    return
  }
  const lookup = z.object({
    reference: z.string().trim().min(5).max(24),
    email: z.string().email().max(254).transform((email) => email.trim().toLowerCase()),
  }).parse(request.query)
  const booking = await prisma.booking.findFirst({
    where: {
      reference: lookup.reference.toUpperCase(),
      guestEmail: lookup.email,
      ...(user ? { customerId: user.id } : {}),
    },
    include: { room: { select: { number: true, name: true } }, payments: true },
  })
  if (!booking) {
    response.status(404).json({ error: 'We could not find a booking with that reference and email.' })
    return
  }
  response.json(withOccupantGenders(booking))
})

bookingsRouter.get(
  '/',
  requireAuth,
  allowRoles('ADMIN', 'HOTEL_MANAGER', 'RECEPTIONIST'),
  async (request, response) => {
    const status = typeof request.query.status === 'string' ? request.query.status : undefined
    if (status && !bookingStatuses.includes(status as BookingStatusType)) {
      response.status(400).json({ error: 'Unknown booking status.' })
      return
    }
    const bookings = await prisma.booking.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(typeof request.query.search === 'string' && request.query.search.trim()
          ? {
              OR: [
                { reference: { contains: request.query.search.trim() } },
                { guestName: { contains: request.query.search.trim() } },
                { guestEmail: { contains: request.query.search.trim() } },
              ],
            }
          : {}),
      },
      include: { room: { select: { number: true, name: true } }, payments: true },
      orderBy: { checkIn: 'desc' },
      take: 200,
    })
    response.json(bookings.map(withOccupantGenders))
  },
)

bookingsRouter.patch(
  '/:id/status',
  requireAuth,
  allowRoles('ADMIN', 'RECEPTIONIST'),
  async (request, response) => {
    const id = z.string().parse(request.params.id)
    const { status } = z.object({
      status: z.enum(['CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED']),
    }).parse(request.body)
    const current = await prisma.booking.findUnique({ where: { id } })
    if (!current) {
      response.status(404).json({ error: 'Booking not found.' })
      return
    }
    const transitions: Record<BookingStatusType, BookingStatusType[]> = {
      PENDING: [BookingStatus.CONFIRMED, BookingStatus.CANCELLED],
      CONFIRMED: [BookingStatus.CHECKED_IN, BookingStatus.CANCELLED],
      CHECKED_IN: [BookingStatus.CHECKED_OUT],
      CHECKED_OUT: [],
      CANCELLED: [],
    }
    if (!isBookingStatus(current.status) || !transitions[current.status].includes(status)) {
      response.status(409).json({ error: `Cannot change booking from ${current.status} to ${status}.` })
      return
    }
    if (status === BookingStatus.CHECKED_IN) {
      if (current.checkIn.toISOString().slice(0, 10) > hotelDateString()) {
        response.status(409).json({ error: 'This guest is not scheduled to check in yet.' })
        return
      }
      const [room, otherCurrentStay] = await Promise.all([
        prisma.room.findUnique({ where: { id: current.roomId } }),
        prisma.booking.findFirst({
          where: {
            id: { not: current.id },
            roomId: current.roomId,
            status: BookingStatus.CHECKED_IN,
            checkIn: { lte: new Date(`${hotelDateString()}T00:00:00.000Z`) },
            checkOut: { gt: new Date(`${hotelDateString()}T00:00:00.000Z`) },
          },
        }),
      ])
      if (!room || room.status !== 'AVAILABLE') {
        response.status(409).json({ error: 'This room must be serviced and available before check-in.' })
        return
      }
      if (otherCurrentStay) {
        response.status(409).json({ error: 'Another guest is still checked in to this room.' })
        return
      }
    }

    const user = response.locals.user as AuthUser
    let updated
    try {
      updated = await prisma.$transaction(async (transaction) => {
        const changed = await transaction.booking.updateMany({
          where: { id: current.id, status: current.status },
          data: { status },
        })
        if (changed.count !== 1) throw new BookingConflictError()
        const booking = await transaction.booking.findUniqueOrThrow({
          where: { id: current.id },
          include: { room: true },
        })
        if (status === BookingStatus.CHECKED_OUT) {
          await transaction.cleaningTask.create({
            data: {
              roomId: booking.roomId,
              bookingId: booking.id,
              status: CleaningStatus.PENDING,
              note: `Turnover cleaning after booking ${booking.reference}`,
            },
          })
          await transaction.room.update({
            where: { id: booking.roomId },
            data: { status: 'CLEANING' },
          })
        }
        return booking
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error) {
      if (error instanceof BookingConflictError || (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034')) {
        response.status(409).json({ error: 'This reservation changed while you were updating it. Refresh and try again.' })
        return
      }
      throw error
    }
    await audit(user, `booking.${status.toLowerCase()}`, 'booking', updated.id)
    response.json(withOccupantGenders(updated))
  },
)

bookingsRouter.post(
  '/:id/payments',
  requireAuth,
  allowRoles('ADMIN', 'RECEPTIONIST', 'FINANCE'),
  async (request, response) => {
    const id = z.string().parse(request.params.id)
    const { amount } = z.object({ amount: z.coerce.number().positive().max(100_000) }).parse(request.body)
    const booking = await prisma.booking.findUnique({ where: { id } })
    if (!booking) {
      response.status(404).json({ error: 'Booking not found.' })
      return
    }
    if (booking.status === BookingStatus.CANCELLED) {
      response.status(409).json({ error: 'A cancelled reservation cannot receive payment.' })
      return
    }
    let received
    try {
      received = await prisma.$transaction(async (transaction) => {
        const paid = await transaction.payment.aggregate({
          where: { bookingId: booking.id, status: PaymentStatus.PAID },
          _sum: { amount: true },
        })
        const balance = booking.totalAmount.minus(paid._sum.amount ?? new Prisma.Decimal(0))
        const receivedAmount = new Prisma.Decimal(amount)
        if (receivedAmount.gt(balance)) throw new PaymentConflictError()

        const pending = await transaction.payment.findFirst({
          where: { bookingId: booking.id, status: PaymentStatus.PENDING },
          orderBy: { createdAt: 'asc' },
        })
        const payment = pending
          ? await transaction.payment.update({
              where: { id: pending.id },
              data: { status: PaymentStatus.PAID, amount: receivedAmount, receivedAt: new Date() },
            })
          : await transaction.payment.create({
              data: { bookingId: booking.id, method: PaymentMethod.CASH, status: PaymentStatus.PAID, amount: receivedAmount, receivedAt: new Date() },
            })
        if (receivedAmount.lt(balance)) {
          await transaction.payment.create({
            data: {
              bookingId: booking.id,
              method: PaymentMethod.CASH,
              status: PaymentStatus.PENDING,
              amount: balance.minus(receivedAmount),
            },
          })
        }
        await transaction.transaction.create({
          data: {
            type: TransactionType.INCOME,
            category: 'Room bookings',
            description: `Cash payment for booking ${booking.reference}`,
            amount: receivedAmount,
            bookingId: booking.id,
            recordedById: (response.locals.user as AuthUser).id,
          },
        })
        return payment
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error) {
      if (error instanceof PaymentConflictError || (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034')) {
        response.status(409).json({ error: 'Payment exceeds the remaining balance or another payment was recorded at the same time.' })
        return
      }
      throw error
    }
    await audit(response.locals.user as AuthUser, 'payment.cash_received', 'booking', booking.id, { amount })
    response.status(201).json(received)
  },
)

class PaymentConflictError extends Error {}
