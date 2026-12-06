import { Prisma } from '@prisma/client'
import { Router } from 'express'
import { z } from 'zod'
import { audit } from '../lib/audit.js'
import { prisma } from '../lib/prisma.js'
import { allowRoles, requireAuth, type AuthUser } from '../middleware/auth.js'

export const promotionsRouter = Router()
const promotionSchema = z.object({
  code: z.string().trim().min(3).max(24).transform((value) => value.toUpperCase()),
  description: z.string().trim().min(2).max(300),
  discountType: z.enum(['PERCENT', 'FIXED']),
  discountValue: z.coerce.number().positive().max(100_000),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  active: z.boolean().default(true),
}).refine((value) => new Date(value.endsAt) > new Date(value.startsAt), {
  message: 'Promotion end date must be after its start date.',
  path: ['endsAt'],
}).refine((value) => value.discountType !== 'PERCENT' || value.discountValue <= 100, {
  message: 'Percentage discount cannot exceed 100%.',
  path: ['discountValue'],
})

promotionsRouter.get('/active', async (_request, response) => {
  const now = new Date()
  const promotions = await prisma.promotion.findMany({
    where: { active: true, startsAt: { lte: now }, endsAt: { gte: now } },
    select: { code: true, description: true, discountType: true, discountValue: true },
    orderBy: { endsAt: 'asc' },
  })
  response.json(promotions)
})

promotionsRouter.get('/', requireAuth, allowRoles('ADMIN'), async (_request, response) => {
  response.json(await prisma.promotion.findMany({ orderBy: { createdAt: 'desc' } }))
})

promotionsRouter.post('/', requireAuth, allowRoles('ADMIN'), async (request, response) => {
  const input = promotionSchema.parse(request.body)
  const promotion = await prisma.promotion.create({
    data: {
      ...input,
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
      discountValue: new Prisma.Decimal(input.discountValue),
    },
  })
  await audit(response.locals.user as AuthUser, 'promotion.created', 'promotion', promotion.id)
  response.status(201).json(promotion)
})

promotionsRouter.patch('/:id', requireAuth, allowRoles('ADMIN'), async (request, response) => {
  const id = z.string().parse(request.params.id)
  const input = z.object({ active: z.boolean() }).parse(request.body)
  const promotion = await prisma.promotion.update({ where: { id }, data: input })
  await audit(response.locals.user as AuthUser, 'promotion.updated', 'promotion', promotion.id)
  response.json(promotion)
})
