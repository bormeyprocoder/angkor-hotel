import { Router } from 'express'
import { z } from 'zod'
import { audit } from '../lib/audit.js'
import { prisma } from '../lib/prisma.js'
import { allowRoles, requireAuth, type AuthUser } from '../middleware/auth.js'

export const reviewsRouter = Router()

reviewsRouter.post('/', async (request, response) => {
  const input = z.object({
    guestName: z.string().trim().min(2).max(120),
    email: z.string().email().max(254).transform((email) => email.trim().toLowerCase()),
    rating: z.coerce.number().int().min(1).max(5),
    message: z.string().trim().min(10).max(2000),
  }).parse(request.body)
  const review = await prisma.review.create({ data: input })
  response.status(201).json({ id: review.id, message: 'Thank you for sharing your feedback.' })
})

reviewsRouter.get('/', requireAuth, allowRoles('ADMIN', 'HOTEL_MANAGER', 'RECEPTIONIST'), async (_request, response) => {
  response.json(await prisma.review.findMany({ orderBy: { createdAt: 'desc' } }))
})

reviewsRouter.patch('/:id', requireAuth, allowRoles('ADMIN', 'RECEPTIONIST'), async (request, response) => {
  const id = z.string().parse(request.params.id)
  const input = z.object({
    response: z.string().trim().max(2000).nullable().optional(),
    resolved: z.boolean().optional(),
  }).parse(request.body)
  const review = await prisma.review.update({ where: { id }, data: input })
  await audit(response.locals.user as AuthUser, 'review.updated', 'review', review.id)
  response.json(review)
})
