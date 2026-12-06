export function hotelDateString(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Phnom_Penh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

export function monthStart(date: Date) {
  const dateString = hotelDateString(date)
  return hotelDateStart(new Date(`${dateString.slice(0, 7)}-01T00:00:00.000Z`))
}

export function hotelDateStart(date: Date) {
  return new Date(date.getTime() - 7 * 60 * 60 * 1000)
}
