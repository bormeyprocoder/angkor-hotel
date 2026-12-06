import cookieParser from 'cookie-parser'
import cors from 'cors'
import 'dotenv/config'
import express, { type NextFunction, type Request, type Response } from 'express'
import rateLimit from 'express-rate-limit'
import { ZodError } from 'zod'
import { Prisma } from '@prisma/client'
import { authRouter } from './routes/auth.js'
import { bookingsRouter } from './routes/bookings.js'
import { dashboardRouter } from './routes/dashboard.js'
import { employeesRouter } from './routes/employees.js'
import { financeRouter } from './routes/finance.js'
import { housekeepingRouter } from './routes/housekeeping.js'
import { promotionsRouter } from './routes/promotions.js'
import { reviewsRouter } from './routes/reviews.js'
import { roomsRouter } from './routes/rooms.js'

const app = express()
app.set('trust proxy', 1)
const port = Number(process.env.PORT ?? 4000)
const frontendOrigin = process.env.FRONTEND_ORIGIN ?? 'http://localhost:5173'

app.disable('x-powered-by')
app.use(cors({ origin: frontendOrigin, credentials: true }))
app.use(express.json({ limit: '1mb' }))
app.use(cookieParser())
app.get('/', (_request, response) => {
  response.json({ service: 'ANGKOR HOTEL API', health: '/api/health' })
})
app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok', service: 'ANGKOR HOTEL API', timestamp: new Date().toISOString() })
})

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Try again in 15 minutes.' },
})
const publicFormLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

app.use('/api/auth/login', loginLimiter)
app.post('/api/auth/register', publicFormLimiter)
app.post('/api/bookings', publicFormLimiter)
app.post('/api/reviews', publicFormLimiter)
app.post('/api/housekeeping/request', publicFormLimiter)
app.use('/api/auth', authRouter)
app.use('/api/rooms', roomsRouter)
app.use('/api/bookings', bookingsRouter)
app.use('/api/dashboard', dashboardRouter)
app.use('/api/employees', employeesRouter)
app.use('/api/finance', financeRouter)
app.use('/api/housekeeping', housekeepingRouter)
app.use('/api/promotions', promotionsRouter)
app.use('/api/reviews', reviewsRouter)

app.use((_request, response) => {
  response.status(404).json({ error: 'API route not found.' })
})

app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
  if (error instanceof ZodError) {
    response.status(400).json({
      error: 'Please check the information you entered.',
      details: error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    })
    return
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      response.status(409).json({ error: 'A record with that email, room number, or code already exists.' })
      return
    }
    if (error.code === 'P2025') {
      response.status(404).json({ error: 'The requested record was not found.' })
      return
    }
  }
  if (
    error instanceof Prisma.PrismaClientInitializationError ||
    (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P1001')
  ) {
    response.status(503).json({ error: 'The local hotel database is unavailable. Check DATABASE_URL and run the database migration.' })
    return
  }
  console.error('Unhandled API error:', error)
  response.status(500).json({ error: 'An unexpected server error occurred.' })
})

if (
  !process.env.JWT_SECRET ||
  process.env.JWT_SECRET.length < 32 ||
  process.env.JWT_SECRET.includes('replace-this')
) {
  throw new Error('JWT_SECRET must be a unique random value of at least 32 characters.')
}

app.listen(port, () => {
  console.log(`ANGKOR HOTEL API listening on http://localhost:${port}`)
})
