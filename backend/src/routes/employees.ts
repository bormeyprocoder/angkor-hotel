import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { audit } from '../lib/audit.js'
import { StaffRole, staffRoles } from '../lib/enums.js'
import { prisma } from '../lib/prisma.js'
import { allowRoles, requireAuth, type AuthUser } from '../middleware/auth.js'

export const employeesRouter = Router()
const employeeInput = z.object({
  email: z.string().email().max(254).transform((email) => email.trim().toLowerCase()),
  fullName: z.string().trim().min(2).max(120),
  role: z.enum(staffRoles),
  password: z.string().min(12).max(200).optional(),
  active: z.boolean().optional(),
})

employeesRouter.get('/', requireAuth, allowRoles('ADMIN', 'HOTEL_MANAGER'), async (_request, response) => {
  const employees = await prisma.user.findMany({
    where: { role: { not: 'CUSTOMER' } },
    select: { id: true, email: true, fullName: true, role: true, active: true, createdAt: true },
    orderBy: { fullName: 'asc' },
  })
  response.json(employees)
})

employeesRouter.post('/', requireAuth, allowRoles('ADMIN'), async (request, response) => {
  const input = employeeInput.extend({
    password: z.string().min(12).max(200),
  }).parse(request.body)
  const { password, ...details } = input
  const employee = await prisma.user.create({
    data: { ...details, passwordHash: await bcrypt.hash(password, 12) },
    select: { id: true, email: true, fullName: true, role: true, active: true, createdAt: true },
  })
  await audit(response.locals.user as AuthUser, 'employee.created', 'user', employee.id)
  response.status(201).json(employee)
})

employeesRouter.patch('/:id', requireAuth, allowRoles('ADMIN'), async (request, response) => {
  const id = z.string().parse(request.params.id)
  const input = employeeInput.partial().parse(request.body)
  if (Object.keys(input).length === 0) {
    response.status(400).json({ error: 'Provide at least one employee field to update.' })
    return
  }
  const { password, ...details } = input
  const employee = await prisma.user.update({
    where: { id },
    data: {
      ...details,
      ...(password ? { passwordHash: await bcrypt.hash(password, 12) } : {}),
    },
    select: { id: true, email: true, fullName: true, role: true, active: true, createdAt: true },
  })
  await audit(response.locals.user as AuthUser, 'employee.updated', 'user', employee.id)
  response.json(employee)
})
