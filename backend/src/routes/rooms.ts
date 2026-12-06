import { Router } from 'express'
import { z } from 'zod'
import { audit } from '../lib/audit.js'
import { parseDate } from '../lib/dates.js'
import { RoomStatus } from '../lib/enums.js'
import { prisma } from '../lib/prisma.js'
import { allowRoles, requireAuth, type AuthUser } from '../middleware/auth.js'

export const roomsRouter = Router()
const roomSchema = z.object({
  number: z.string().trim().min(1).max(12),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(1000).default(''),
  type: z.string().trim().min(1).max(40),
  pricePerNight: z.coerce.number().positive().max(100_000),
  capacity: z.coerce.number().int().min(1).max(12),
  amenities: z.array(z.string().trim().min(1).max(40)).max(30).default([]),
  imageUrl: z.union([z.string().url().max(1000), z.literal('')]).optional(),
})

roomsRouter.get('/', async (request, response) => {
  const checkInValue = typeof request.query.checkIn === 'string' ? request.query.checkIn : null
  const checkOutValue = typeof request.query.checkOut === 'string' ? request.query.checkOut : null
  let blockedRoomIds: string[] = []

  if (checkInValue || checkOutValue) {
    const checkIn = checkInValue ? parseDate(checkInValue) : null
    const checkOut = checkOutValue ? parseDate(checkOutValue) : null
    if (!checkIn || !checkOut || checkOut <= checkIn) {
      response.status(400).json({ error: 'Enter valid check-in and check-out dates.' })
      return
    }
    const conflicts = await prisma.booking.findMany({
      where: {
        status: { in: ['PENDING', 'CONFIRMED', 'CHECKED_IN'] },
        checkIn: { lt: checkOut },
        checkOut: { gt: checkIn },
      },
      select: { roomId: true },
    })
    blockedRoomIds = conflicts.map((booking) => booking.roomId)
  }

  const rooms = await prisma.room.findMany({
    where: { active: true },
    orderBy: [{ type: 'asc' }, { number: 'asc' }],
  })
  response.json(
    rooms.map((room) => ({
      ...room,
      amenities: JSON.parse(room.amenities) as string[],
      isAvailable: room.status === RoomStatus.AVAILABLE && !blockedRoomIds.includes(room.id),
    })),
  )
})

roomsRouter.post(
  '/',
  requireAuth,
  allowRoles('ADMIN'),
  async (request, response) => {
    const data = roomSchema.parse(request.body)
    const room = await prisma.room.create({
      data: {
        ...data,
        amenities: JSON.stringify(data.amenities),
        imageUrl: data.imageUrl || null,
      },
    })
    await audit(response.locals.user as AuthUser, 'room.created', 'room', room.id)
    response.status(201).json(room)
  },
)

roomsRouter.patch(
  '/:id',
  requireAuth,
  allowRoles('ADMIN'),
  async (request, response) => {
    const id = z.string().parse(request.params.id)
    const data = roomSchema.partial().parse(request.body)
    const { amenities, ...roomData } = data
    const room = await prisma.room.update({
      where: { id },
      data: {
        ...roomData,
        ...(amenities !== undefined ? { amenities: JSON.stringify(amenities) } : {}),
        ...(data.imageUrl !== undefined ? { imageUrl: data.imageUrl || null } : {}),
      },
    })
    await audit(response.locals.user as AuthUser, 'room.updated', 'room', room.id)
    response.json(room)
  },
)

roomsRouter.patch(
  '/:id/status',
  requireAuth,
  allowRoles('ADMIN', 'RECEPTIONIST'),
  async (request, response) => {
    const roomId = z.string().parse(request.params.id)
    const { status } = z.object({ status: z.enum(['AVAILABLE', 'MAINTENANCE']) }).parse(request.body)
    if (status === 'AVAILABLE') {
      const unfinishedTask = await prisma.cleaningTask.findFirst({
        where: { roomId, status: { not: 'COMPLETED' } },
      })
      if (unfinishedTask) {
        response.status(409).json({ error: 'Complete all room cleaning tasks before marking it available.' })
        return
      }
    }
    if (status === 'MAINTENANCE') {
      const activeBooking = await prisma.booking.findFirst({
        where: {
          roomId,
          status: { in: ['PENDING', 'CONFIRMED', 'CHECKED_IN'] },
        },
      })
      if (activeBooking) {
        response.status(409).json({ error: 'This room has an active booking and cannot be taken out of service.' })
        return
      }
    }
    const room = await prisma.room.update({
      where: { id: roomId },
      data: { status },
    })
    await audit(response.locals.user as AuthUser, 'room.status_changed', 'room', room.id, { status })
    response.json(room)
  },
)

roomsRouter.delete(
  '/:id',
  requireAuth,
  allowRoles('ADMIN'),
  async (request, response) => {
    const id = z.string().parse(request.params.id)
    const activeBooking = await prisma.booking.findFirst({
      where: { roomId: id, status: { in: ['PENDING', 'CONFIRMED', 'CHECKED_IN'] } },
    })
    if (activeBooking) {
      response.status(409).json({ error: 'This room has bookings and cannot be deactivated.' })
      return
    }
    const room = await prisma.room.update({
      where: { id },
      data: { active: false },
    })
    await audit(response.locals.user as AuthUser, 'room.deactivated', 'room', room.id)
    response.status(204).end()
  },
)
