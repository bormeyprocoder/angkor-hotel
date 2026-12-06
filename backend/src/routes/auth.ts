import { Router } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { isAccountRole, AccountRole } from '../lib/enums.js'
import { prisma } from '../lib/prisma.js'
import { requireAuth, sessionCookie, type AuthUser } from '../middleware/auth.js'

export const authRouter = Router()
const cookieName = 'angkor_session'
const loginSchema = z.object({
  email: z.string().email().max(254).transform((email) => email.trim().toLowerCase()),
  password: z.string().min(1).max(200),
})

authRouter.post('/login', async (request, response) => {
  const { email, password } = loginSchema.parse(request.body)
  const user = await prisma.user.findUnique({ where: { email } })
  if (!user || !user.active || !isAccountRole(user.role) || !(await bcrypt.compare(password, user.passwordHash))) {
    response.status(401).json({ error: 'Email or password is incorrect.' })
    return
  }

  const secret = process.env.JWT_SECRET
  if (!secret) throw new Error('JWT_SECRET is not configured.')
  const sessionUser: AuthUser = {
    id: user.id,
    email: user.email,
    role: user.role,
    fullName: user.fullName,
  }
  const token = jwt.sign(sessionUser, secret, { expiresIn: '8h' })
  response.cookie(cookieName, token, sessionCookie(token, process.env.NODE_ENV === 'production'))
  response.json({ user: sessionUser })
})

authRouter.post('/register', async (request, response) => {
  const input = z.object({
    email: z.string().email().max(254).transform((email) => email.trim().toLowerCase()),
    fullName: z.string().trim().min(2).max(120),
    password: z.string().min(12).max(200),
  }).strict().parse(request.body)
  const user = await prisma.user.create({
    data: {
      email: input.email,
      fullName: input.fullName,
      passwordHash: await bcrypt.hash(input.password, 12),
      role: AccountRole.CUSTOMER,
    },
    select: { id: true, email: true, fullName: true, role: true },
  })
  const secret = process.env.JWT_SECRET
  if (!secret) throw new Error('JWT_SECRET is not configured.')
  const sessionUser: AuthUser = { ...user, role: AccountRole.CUSTOMER }
  const token = jwt.sign(sessionUser, secret, { expiresIn: '8h' })
  response.cookie(cookieName, token, sessionCookie(token, process.env.NODE_ENV === 'production'))
  response.status(201).json({ user: sessionUser })
})

authRouter.patch('/me', requireAuth, async (request, response) => {
  const input = z.object({
    fullName: z.string().trim().min(2).max(120).optional(),
    currentPassword: z.string().min(1).max(200).optional(),
    newPassword: z.string().min(12).max(200).optional(),
  }).refine((value) => value.fullName !== undefined || value.newPassword !== undefined, {
    message: 'Provide a name or new password.',
  }).refine((value) => !value.newPassword || Boolean(value.currentPassword), {
    message: 'Current password is required to change your password.',
    path: ['currentPassword'],
  }).parse(request.body)
  const sessionUser = response.locals.user as AuthUser
  let passwordHash: string | undefined
  if (input.newPassword) {
    const account = await prisma.user.findUniqueOrThrow({ where: { id: sessionUser.id } })
    if (!input.currentPassword || !(await bcrypt.compare(input.currentPassword, account.passwordHash))) {
      response.status(400).json({ error: 'Current password is incorrect.' })
      return
    }
    passwordHash = await bcrypt.hash(input.newPassword, 12)
  }
  const updated = await prisma.user.update({
    where: { id: sessionUser.id },
    data: {
      ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
      ...(passwordHash ? { passwordHash } : {}),
    },
    select: { id: true, email: true, role: true, fullName: true },
  })
  if (!isAccountRole(updated.role)) {
    response.status(500).json({ error: 'Account role is invalid.' })
    return
  }
  response.json({ user: { ...updated, role: updated.role } })
})

authRouter.post('/logout', (_request, response) => {
  response.clearCookie(cookieName, {
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  })
  response.status(204).end()
})

authRouter.get('/me', requireAuth, (_request, response) => {
  response.json({ user: response.locals.user })
})
