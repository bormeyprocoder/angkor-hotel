import assert from 'node:assert/strict'
import test from 'node:test'
import { z } from 'zod'
import { occupantCountMatches, occupantSelectionFields } from './occupant-genders.js'

const selectionSchema = z.object(occupantSelectionFields)

test('requires one supported gender selection per occupant', () => {
  const valid = selectionSchema.safeParse({ occupants: 2, occupantGenders: ['WOMAN', 'PREFER_NOT_TO_SAY'] })
  assert.equal(valid.success, true)
  if (valid.success) assert.equal(occupantCountMatches(valid.data), true)

  const missingSelection = selectionSchema.safeParse({ occupants: 2, occupantGenders: ['MAN'] })
  assert.equal(missingSelection.success, true)
  if (missingSelection.success) assert.equal(occupantCountMatches(missingSelection.data), false)

  assert.equal(selectionSchema.safeParse({ occupants: 1, occupantGenders: ['UNKNOWN'] }).success, false)
})
