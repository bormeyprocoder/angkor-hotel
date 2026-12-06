import type { RequestHandler } from 'express'
import jwt, { type JwtPayload } from 'jsonwebtoken'
import { isAccountRole, type AccountRole } from '../lib/enums.js'
import { prisma } from '../lib/prisma.js'

export type AuthUser = {
  id: string
  email: string
  role: AccountRole
  fullName: string
}

const cookieName = 'angkor_session'

async function getSessionUser(request: Parameters<RequestHandler>[0], response: Parameters<RequestHandler>[1]): Promise<AuthUser | null | false> {
  const token = request.cookies?.[cookieName]
  const secret = process.env.JWT_SECRET
  if (!token) return null
  if (!secret) {
    response.status(401).json({ error: 'Please sign in to continue.' })
    return false
  }

  let payload: JwtPayload & { id?: unknown }
  try {
    payload = jwt.verify(token, secret) as JwtPayload & { id?: unknown }
  } catch {
    response.clearCookie(cookieName, { sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' })
    response.status(401).json({ error: 'Your session has expired. Please sign in again.' })
    return false
  }
  if (typeof payload.id !== 'string') {
    response.clearCookie(cookieName, { sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' })
    response.status(401).json({ error: 'Your session is invalid. Please sign in again.' })
    return false
  }
  const account = await prisma.user.findUnique({ where: { id: payload.id } })
  if (!account || !account.active || !isAccountRole(account.role)) {
    response.clearCookie(cookieName, { sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' })
    response.status(401).json({ error: 'This staff account is inactive.' })
    return false
  }
  return {
    id: account.id,
    email: account.email,
    role: account.role,
    fullName: account.fullName,
  }
}

export const requireAuth: RequestHandler = async (request, response, next) => {
  const user = await getSessionUser(request, response)
  if (!user) {
    if (user === null) response.status(401).json({ error: 'Please sign in to continue.' })
    return
  }
  response.locals.user = user
  next()
}

export const optionalAuth: RequestHandler = async (request, response, next) => {
  const user = await getSessionUser(request, response)
  if (user === false) return
  if (user) response.locals.user = user
  next()
}

export function allowRoles(...roles: AuthUser['role'][]): RequestHandler {
  return (_request, response, next) => {
    const user = response.locals.user as AuthUser | undefined
    if (!user || !roles.includes(user.role)) {
      response.status(403).json({ error: 'You do not have permission to do this.' })
      return
    }
    next()
  }
}

export function sessionCookie(token: string, secure: boolean) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure,
    maxAge: 8 * 60 * 60 * 1000,
    path: '/',
  }
}
