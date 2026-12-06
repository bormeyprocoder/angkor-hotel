import { Prisma } from '@prisma/client'
import { Router } from 'express'
import { z } from 'zod'
import { audit } from '../lib/audit.js'
import { TransactionType } from '../lib/enums.js'
import { parseDate } from '../lib/dates.js'
import { hotelDateStart } from '../lib/hotel-date.js'
import { prisma } from '../lib/prisma.js'
import { allowRoles, requireAuth, type AuthUser } from '../middleware/auth.js'

export const financeRouter = Router()
const transactionSchema = z.object({
  type: z.enum(['INCOME', 'EXPENSE']),
  category: z.string().trim().min(1).max(60),
  description: z.string().trim().min(2).max(300),
  amount: z.coerce.number().positive().max(1_000_000),
  occurredAt: z.string().optional(),
  bookingId: z.string().nullable().optional(),
})

financeRouter.get('/summary', requireAuth, allowRoles('ADMIN', 'HOTEL_MANAGER', 'FINANCE'), async (request, response) => {
  const startValue = typeof request.query.start === 'string' ? request.query.start : undefined
  const endValue = typeof request.query.end === 'string' ? request.query.end : undefined
  const startDate = startValue ? parseDate(startValue) : undefined
  const endDate = endValue ? parseDate(endValue) : undefined
  if ((startValue && !startDate) || (endValue && !endDate) || (startDate && endDate && endDate < startDate)) {
    response.status(400).json({ error: 'Enter a valid date range.' })
    return
  }
  const occurredAt = {
    ...(startDate ? { gte: hotelDateStart(startDate) } : {}),
    ...(endDate ? { lt: hotelDateStart(new Date(endDate.getTime() + 86_400_000)) } : {}),
  }
  const where: Prisma.TransactionWhereInput =
    startDate || endDate ? { occurredAt } : {}
  const [transactions, income, expenses] = await Promise.all([
    prisma.transaction.findMany({
      where,
      include: { recordedBy: { select: { fullName: true } } },
      orderBy: { occurredAt: 'desc' },
      take: 500,
    }),
    prisma.transaction.aggregate({
      where: { ...where, type: TransactionType.INCOME },
      _sum: { amount: true },
    }),
    prisma.transaction.aggregate({
      where: { ...where, type: TransactionType.EXPENSE },
      _sum: { amount: true },
    }),
  ])
  const incomeTotal = Number(income._sum.amount ?? 0)
  const expenseTotal = Number(expenses._sum.amount ?? 0)
  response.json({
    income: incomeTotal,
    expenses: expenseTotal,
    operatingSurplus: incomeTotal - expenseTotal,
    transactions,
  })
})

financeRouter.get('/payments', requireAuth, allowRoles('ADMIN', 'FINANCE'), async (_request, response) => {
  const payments = await prisma.payment.findMany({
    include: { booking: { select: { reference: true, room: { select: { number: true } } } } },
    orderBy: { createdAt: 'desc' },
    take: 500,
  })
  response.json(payments.map((payment) => ({
    id: payment.id,
    reference: payment.booking.reference,
    roomNumber: payment.booking.room.number,
    method: payment.method,
    status: payment.status,
    amount: payment.amount,
    receivedAt: payment.receivedAt,
    createdAt: payment.createdAt,
  })))
})

financeRouter.get('/payment-bookings', requireAuth, allowRoles('ADMIN', 'FINANCE'), async (_request, response) => {
  const bookings = await prisma.booking.findMany({
    where: { status: { in: ['PENDING', 'CONFIRMED', 'CHECKED_IN'] } },
    include: {
      room: { select: { number: true } },
      payments: { where: { status: 'PAID' }, select: { amount: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
  })
  response.json(bookings.map((booking) => {
    const paid = booking.payments.reduce((sum, payment) => sum.plus(payment.amount), new Prisma.Decimal(0))
    return {
      id: booking.id,
      reference: booking.reference,
      roomNumber: booking.room.number,
      totalAmount: booking.totalAmount,
      paidAmount: paid,
      balance: booking.totalAmount.minus(paid),
    }
  }))
})

financeRouter.post('/transactions', requireAuth, allowRoles('ADMIN', 'FINANCE'), async (request, response) => {
  const input = transactionSchema.parse(request.body)
  let occurredAt: Date | undefined
  if (input.occurredAt) {
    occurredAt = parseDate(input.occurredAt) ?? undefined
    if (!occurredAt) {
      response.status(400).json({ error: 'Transaction date must be a valid calendar date.' })
      return
    }
  }
  if (input.bookingId) {
    const booking = await prisma.booking.findUnique({ where: { id: input.bookingId } })
    if (!booking) {
      response.status(400).json({ error: 'The selected booking does not exist.' })
      return
    }
  }
  const user = response.locals.user as AuthUser
  const transaction = await prisma.transaction.create({
    data: {
      ...input,
      amount: new Prisma.Decimal(input.amount),
      recordedById: user.id,
      ...(occurredAt ? { occurredAt: hotelDateStart(occurredAt) } : {}),
    },
    include: { recordedBy: { select: { fullName: true } } },
  })
  await audit(user, 'finance.transaction_created', 'transaction', transaction.id, {
    type: transaction.type,
    amount: input.amount,
    category: transaction.category,
  })
  response.status(201).json(transaction)
})

financeRouter.patch('/transactions/:id', requireAuth, allowRoles('ADMIN', 'FINANCE'), async (request, response) => {
  const id = z.string().parse(request.params.id)
  const input = transactionSchema.partial().parse(request.body)
  if (Object.keys(input).length === 0) {
    response.status(400).json({ error: 'Provide at least one transaction field to update.' })
    return
  }
  const occurredAt = input.occurredAt === undefined ? undefined : parseDate(input.occurredAt)
  if (input.occurredAt !== undefined && !occurredAt) {
    response.status(400).json({ error: 'Transaction date must be a valid calendar date.' })
    return
  }
  const user = response.locals.user as AuthUser
  const transaction = await prisma.transaction.update({
    where: { id },
    data: {
      ...(input.type !== undefined ? { type: input.type } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.amount !== undefined ? { amount: new Prisma.Decimal(input.amount) } : {}),
      ...(occurredAt ? { occurredAt: hotelDateStart(occurredAt) } : {}),
      ...(input.bookingId !== undefined ? { bookingId: input.bookingId } : {}),
    },
    include: { recordedBy: { select: { fullName: true } } },
  })
  await audit(user, 'finance.transaction_updated', 'transaction', transaction.id)
  response.json(transaction)
})
