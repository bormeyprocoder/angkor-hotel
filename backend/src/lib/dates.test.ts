import assert from 'node:assert/strict'
import test from 'node:test'
import { nightsBetween, parseDate } from './dates.js'

test('parseDate accepts valid calendar dates only', () => {
  assert.equal(parseDate('2028-02-29')?.toISOString(), '2028-02-29T00:00:00.000Z')
  assert.equal(parseDate('2027-02-29'), null)
  assert.equal(parseDate('2027-13-01'), null)
  assert.equal(parseDate('2027-1-01'), null)
})

test('nightsBetween counts full hotel nights', () => {
  const checkIn = parseDate('2027-06-10')
  const checkOut = parseDate('2027-06-13')
  assert.ok(checkIn && checkOut)
  assert.equal(nightsBetween(checkIn, checkOut), 3)
})
