export const StaffRole = {
  ADMIN: 'ADMIN',
  HOTEL_MANAGER: 'HOTEL_MANAGER',
  RECEPTIONIST: 'RECEPTIONIST',
  HOUSEKEEPING: 'HOUSEKEEPING',
  FINANCE: 'FINANCE',
} as const
export type StaffRole = (typeof StaffRole)[keyof typeof StaffRole]
export const staffRoles = Object.values(StaffRole) as [StaffRole, ...StaffRole[]]
export const AccountRole = { ...StaffRole, CUSTOMER: 'CUSTOMER' } as const
export type AccountRole = (typeof AccountRole)[keyof typeof AccountRole]
export const isAccountRole = (value: string): value is AccountRole =>
  Object.values(AccountRole).includes(value as AccountRole)

export const RoomStatus = {
  AVAILABLE: 'AVAILABLE',
  CLEANING: 'CLEANING',
  MAINTENANCE: 'MAINTENANCE',
} as const
export type RoomStatus = (typeof RoomStatus)[keyof typeof RoomStatus]

export const BookingStatus = {
  PENDING: 'PENDING',
  CONFIRMED: 'CONFIRMED',
  CHECKED_IN: 'CHECKED_IN',
  CHECKED_OUT: 'CHECKED_OUT',
  CANCELLED: 'CANCELLED',
} as const
export type BookingStatus = (typeof BookingStatus)[keyof typeof BookingStatus]
export const bookingStatuses = Object.values(BookingStatus) as [BookingStatus, ...BookingStatus[]]
export const isBookingStatus = (value: string): value is BookingStatus => bookingStatuses.includes(value as BookingStatus)

export const PaymentMethod = {
  CASH: 'CASH',
  KHQR: 'KHQR',
  ONLINE: 'ONLINE',
} as const

export const PaymentStatus = {
  PENDING: 'PENDING',
  PAID: 'PAID',
  FAILED: 'FAILED',
  REFUNDED: 'REFUNDED',
} as const

export const TransactionType = {
  INCOME: 'INCOME',
  EXPENSE: 'EXPENSE',
} as const

export const CleaningStatus = {
  PENDING: 'PENDING',
  ASSIGNED: 'ASSIGNED',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
} as const
export type CleaningStatus = (typeof CleaningStatus)[keyof typeof CleaningStatus]
export const isCleaningStatus = (value: string): value is CleaningStatus => Object.values(CleaningStatus).includes(value as CleaningStatus)
