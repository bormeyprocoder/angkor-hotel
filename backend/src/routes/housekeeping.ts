import { Router } from 'express'
import { z } from 'zod'
import { audit } from '../lib/audit.js'
import { CleaningStatus, isCleaningStatus, RoomStatus, type CleaningStatus as CleaningStatusType } from '../lib/enums.js'
import { prisma } from '../lib/prisma.js'
import { allowRoles, optionalAuth, requireAuth, type AuthUser } from '../middleware/auth.js'

export const housekeepingRouter = Router()

housekeepingRouter.post('/request', optionalAuth, async (request, response) => {
  const user = response.locals.user as AuthUser | undefined
  if (user && user.role !== 'CUSTOMER') {
    response.status(403).json({ error: 'Only customers can submit a guest housekeeping request.' })
    return
  }
  const input = z.object({
    reference: z.string().trim().min(5).max(24),
    email: z.string().email().max(254).transform((email) => email.trim().toLowerCase()),
    note: z.string().trim().max(500).optional(),
  }).parse(request.body)
  const booking = await prisma.booking.findFirst({
    where: {
      reference: input.reference.toUpperCase(),
      guestEmail: input.email,
      status: 'CHECKED_IN',
      ...(user ? { customerId: user.id } : {}),
    },
  })
  if (!booking) {
    response.status(404).json({ error: 'An active stay matching those details could not be found.' })
    return
  }
  const task = await prisma.cleaningTask.create({
    data: { roomId: booking.roomId, bookingId: booking.id, note: input.note || 'Guest requested room service.' },
  })
  response.status(201).json({ id: task.id, status: task.status })
})

housekeepingRouter.get(
  '/',
  requireAuth,
  allowRoles('ADMIN', 'HOTEL_MANAGER', 'RECEPTIONIST', 'HOUSEKEEPING'),
  async (_request, response) => {
    const user = response.locals.user as AuthUser
    const tasks = await prisma.cleaningTask.findMany({
      where: user.role === 'HOUSEKEEPING'
        ? { OR: [{ assignedToId: user.id }, { assignedToId: null, status: 'PENDING' }] }
        : {},
      include: {
        room: { select: { number: true, name: true, status: true } },
        booking: {
          select: user.role === 'HOUSEKEEPING'
            ? { reference: true, checkOut: true }
            : { reference: true, guestName: true, checkOut: true },
        },
        assignedTo: { select: { id: true, fullName: true } },
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
    })
    response.json(tasks)
  },
)

housekeepingRouter.post(
  '/maintenance',
  requireAuth,
  allowRoles('ADMIN', 'HOUSEKEEPING'),
  async (request, response) => {
    const input = z.object({
      roomId: z.string().min(1),
      note: z.string().trim().min(5).max(500),
    }).parse(request.body)
    const room = await prisma.room.findFirst({ where: { id: input.roomId, active: true } })
    if (!room) {
      response.status(404).json({ error: 'Room not found.' })
      return
    }
    const activeBooking = await prisma.booking.findFirst({
      where: {
        roomId: room.id,
        status: { in: ['PENDING', 'CONFIRMED', 'CHECKED_IN'] },
      },
    })
    if (activeBooking) {
      response.status(409).json({ error: 'This room has an active booking and cannot be taken out of service.' })
      return
    }
    await prisma.room.update({ where: { id: room.id }, data: { status: RoomStatus.MAINTENANCE } })
    await audit(response.locals.user as AuthUser, 'maintenance.reported', 'room', room.id, { note: input.note })
    response.status(201).json({ message: `Maintenance issue reported for room ${room.number}.` })
  },
)

housekeepingRouter.patch(
  '/:id',
  requireAuth,
  allowRoles('ADMIN', 'HOUSEKEEPING'),
  async (request, response) => {
    const id = z.string().parse(request.params.id)
    const input = z.object({
      status: z.enum(['PENDING', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED']).optional(),
      assignedToId: z.string().nullable().optional(),
      note: z.string().trim().max(500).nullable().optional(),
    }).parse(request.body)
    if (Object.keys(input).length === 0) {
      response.status(400).json({ error: 'Provide at least one task field to update.' })
      return
    }

    const task = await prisma.cleaningTask.findUnique({ where: { id } })
    if (!task) {
      response.status(404).json({ error: 'Cleaning task not found.' })
      return
    }
    const user = response.locals.user as AuthUser
    const taskTransitions: Record<CleaningStatusType, CleaningStatusType[]> = {
      PENDING: [CleaningStatus.ASSIGNED],
      ASSIGNED: [CleaningStatus.PENDING, CleaningStatus.IN_PROGRESS],
      IN_PROGRESS: [CleaningStatus.ASSIGNED, CleaningStatus.COMPLETED],
      COMPLETED: [],
    }
    if (input.status && (!isCleaningStatus(task.status) || !taskTransitions[task.status].includes(input.status))) {
      response.status(409).json({ error: `Cannot change cleaning task from ${task.status} to ${input.status}.` })
      return
    }
    if (user.role === 'HOUSEKEEPING' && task.assignedToId && task.assignedToId !== user.id) {
      response.status(403).json({ error: 'This task is assigned to another team member.' })
      return
    }
    if (user.role === 'HOUSEKEEPING' && input.status === CleaningStatus.ASSIGNED) {
      input.assignedToId = user.id
    }
    if (input.assignedToId) {
      const assignee = await prisma.user.findFirst({
        where: { id: input.assignedToId, active: true, role: { in: ['ADMIN', 'HOUSEKEEPING'] } },
      })
      if (!assignee) {
        response.status(400).json({ error: 'Choose an active housekeeping employee.' })
        return
      }
    }

    const updated = await prisma.$transaction(async (transaction) => {
      const updatedTask = await transaction.cleaningTask.update({
        where: { id },
        data: {
          ...input,
          ...(input.status === CleaningStatus.COMPLETED ? { completedAt: new Date() } : {}),
        },
        include: { room: { select: { number: true } }, assignedTo: { select: { fullName: true } } },
      })
      if (input.status === CleaningStatus.COMPLETED) {
        const remainingTasks = await transaction.cleaningTask.count({
          where: {
            roomId: task.roomId,
            id: { not: task.id },
            status: { not: CleaningStatus.COMPLETED },
          },
        })
        if (remainingTasks === 0) {
          await transaction.room.updateMany({
            where: { id: task.roomId, status: RoomStatus.CLEANING },
            data: { status: RoomStatus.AVAILABLE },
          })
        }
      }
      return updatedTask
    })
    await audit(user, 'housekeeping.updated', 'cleaning_task', task.id, input)
    response.json(updated)
  },
)
