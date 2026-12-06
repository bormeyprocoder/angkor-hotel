import { z } from 'zod'

export const occupantGenderValues = ['WOMAN', 'MAN', 'NON_BINARY', 'PREFER_NOT_TO_SAY'] as const
export const occupantGenderSchema = z.enum(occupantGenderValues)
export type OccupantGender = z.infer<typeof occupantGenderSchema>
export const occupantSelectionFields = {
  occupants: z.coerce.number().int().min(1).max(12),
  occupantGenders: z.array(occupantGenderSchema).min(1).max(12),
}

export function occupantCountMatches(input: { occupants: number; occupantGenders: unknown[] }) {
  return input.occupantGenders.length === input.occupants
}

export function withOccupantGenders<T extends { occupantGenders: string }>(booking: T) {
  const { occupantGenders, ...bookingFields } = booking
  return {
    ...bookingFields,
    occupantGenders: z.array(occupantGenderSchema).parse(JSON.parse(occupantGenders)),
  }
}
