import type { Prisma } from '@prisma/client'
import { prisma } from './prisma.js'
import type { AuthUser } from '../middleware/auth.js'

export async function audit(
  user: AuthUser,
  action: string,
  entity: string,
  entityId?: string,
  details?: Prisma.InputJsonValue,
) {
  await prisma.auditEvent.create({
    data: { userId: user.id, action, entity, entityId, details },
  })
}
