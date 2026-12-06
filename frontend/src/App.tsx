import { lazy, Suspense, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BedDouble,
  Building2,
  CalendarDays,
  Check,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  DollarSign,
  DoorOpen,
  FileText,
  LogOut,
  Menu,
  MessageSquareText,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Tag,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import './App.css'
import { api, ApiError } from './lib/api'

const RevenueChart = lazy(() => import('./RevenueChart'))

type Room = {
  id: string
  number: string
  name: string
  type: string
  description: string
  pricePerNight: string | number
  capacity: number
  amenities: string[]
  imageUrl: string | null
  status: string
  isAvailable?: boolean
}

type Booking = {
  id: string
  reference: string
  guestName: string
  guestEmail: string
  guestPhone: string
  occupants: number
  occupantGenders: OccupantGender[]
  checkIn: string
  checkOut: string
  totalAmount: string | number
  status: string
  room: { number: string; name?: string }
  payments?: { status: string; amount: string | number; method: string }[]
}

type OccupantGender = 'WOMAN' | 'MAN' | 'NON_BINARY' | 'PREFER_NOT_TO_SAY'
const occupantGenderOptions: { value: OccupantGender; label: string }[] = [
  { value: 'WOMAN', label: 'Woman' },
  { value: 'MAN', label: 'Man' },
  { value: 'NON_BINARY', label: 'Non-binary' },
  { value: 'PREFER_NOT_TO_SAY', label: 'Prefer not to say' },
]

type AccountRole = 'ADMIN' | 'HOTEL_MANAGER' | 'RECEPTIONIST' | 'HOUSEKEEPING' | 'FINANCE' | 'CUSTOMER'
type StaffUser = { id: string; email: string; fullName: string; role: AccountRole }
const dashboardPaths: Record<AccountRole, string> = {
  ADMIN: '/admin',
  HOTEL_MANAGER: '/manager',
  RECEPTIONIST: '/receptionist',
  HOUSEKEEPING: '/housekeeping',
  FINANCE: '/finance',
  CUSTOMER: '/customer',
}
const dashboardRoutes = [
  { role: 'ADMIN', path: '/admin' },
  { role: 'HOTEL_MANAGER', path: '/manager' },
  { role: 'RECEPTIONIST', path: '/receptionist' },
  { role: 'HOUSEKEEPING', path: '/housekeeping' },
  { role: 'FINANCE', path: '/finance' },
  { role: 'CUSTOMER', path: '/customer' },
] as const satisfies readonly { role: AccountRole; path: string }[]
type Dashboard = {
  rooms: { total: number; available: number; cleaning: number; maintenance: number; reserved: number; occupied: number }
  guestsInHouse: number
  checkInsToday: number
  checkOutsToday: number
  openCleaningTasks: number
  totalBookings: number
  finances: { monthIncome: number; monthExpenses: number; operatingSurplus: number } | null
  revenueChart: { month: string; income: number; expenses: number }[]
  recentBookings: Booking[]
  recentActivity: { id: string; action: string; entity: string; createdAt: string; user: { fullName: string } | null }[]
}

const formatMoney = (value: string | number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(Number(value))
function occupantSummary(booking: Pick<Booking, 'occupants' | 'occupantGenders'>) {
  const counts = new Map<OccupantGender, number>()
  for (const gender of booking.occupantGenders) counts.set(gender, (counts.get(gender) ?? 0) + 1)
  const breakdown = occupantGenderOptions
    .flatMap(({ value, label }) => counts.has(value) ? [`${label}: ${counts.get(value)}`] : [])
    .join(' · ')
  const guestCount = `${booking.occupants} guest${booking.occupants === 1 ? '' : 's'}`
  return `${guestCount} · ${breakdown || 'Gender not recorded'}`
}
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Phnom_Penh' })
const tomorrow = () => {
  const date = new Date(`${today()}T00:00:00`)
  date.setDate(date.getDate() + 1)
  return date.toLocaleDateString('en-CA')
}
const dateLabel = (value: string) =>
  new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

function App() {
  const navigate = useNavigate()
  const location = useLocation()
  const [rooms, setRooms] = useState<Room[]>([])
  const [user, setUser] = useState<StaffUser | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [loadingRooms, setLoadingRooms] = useState(true)
  const [serviceError, setServiceError] = useState('')
  const [roomSearch, setRoomSearch] = useState({ checkIn: today(), checkOut: tomorrow(), guests: 2 })
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null)
  const [bookingResult, setBookingResult] = useState<{ reference: string; totalAmount: number; room: string } | null>(null)
  const [staffOpen, setStaffOpen] = useState(false)
  const [customerOpen, setCustomerOpen] = useState(false)
  const [mobileMenu, setMobileMenu] = useState(false)
  const [lookup, setLookup] = useState<Booking | null>(null)

  async function loadRooms(search = roomSearch) {
    setLoadingRooms(true)
    setServiceError('')
    try {
      const query = new URLSearchParams({ checkIn: search.checkIn, checkOut: search.checkOut })
      const records = await api<Room[]>(`/rooms?${query}`)
      setRooms(records)
    } catch (reason) {
      setServiceError(reason instanceof ApiError ? reason.message : 'Unable to load rooms.')
    } finally {
      setLoadingRooms(false)
    }
  }

  useEffect(() => {
    void loadRooms()
    void api<{ user: StaffUser }>('/auth/me')
      .then(({ user: current }) => setUser(current))
      .catch(() => setUser(null))
      .finally(() => setAuthLoading(false))
  }, [])

  const visibleRooms = useMemo(
    () => rooms.filter((room) => room.capacity >= Number(roomSearch.guests)),
    [rooms, roomSearch.guests],
  )

  const expectedRole = dashboardRoutes.find((route) => route.path === location.pathname)?.role
  const logout = () => {
    void api('/auth/logout', { method: 'POST' }).finally(() => {
      setUser(null)
      navigate('/', { replace: true })
    })
  }

  if (expectedRole) {
    if (authLoading) return <PageLoading />
    if (!user) return <Navigate to="/" replace />
    if (user.role !== expectedRole) return <Navigate to={dashboardPaths[user.role]} replace />
    if (user.role === 'CUSTOMER') {
      return <CustomerApp user={user} onLogout={logout} onBrowse={() => navigate('/stay')} onUserUpdated={setUser} />
    }
    return (
      <StaffApp
        user={user}
        onLogout={logout}
      />
    )
  }
  if (user && (location.pathname !== '/stay' || user.role !== 'CUSTOMER')) {
    return <Navigate to={dashboardPaths[user.role]} replace />
  }
  if (location.pathname !== '/' && location.pathname !== '/stay') return <Navigate to="/" replace />

  return (
    <div className="hotel-site">
      <div className="topline">
        <span>ANGKOR HOTEL <i /> PHNOM PENH, CAMBODIA</span>
        <span>ENGLISH · USD</span>
      </div>
      <header className="site-header">
        <a className="brand" href="#home" aria-label="Angkor Hotel home">
          <span className="brand-mark">A</span>
          <span><strong>ANGKOR</strong><small>HOTEL · PHNOM PENH</small></span>
        </a>
        <button className="mobile-menu" onClick={() => setMobileMenu(!mobileMenu)} aria-label="Toggle menu">
          {mobileMenu ? <X size={21} /> : <Menu size={21} />}
        </button>
        <nav className={mobileMenu ? 'site-nav is-open' : 'site-nav'}>
          <a href="#stay" onClick={() => setMobileMenu(false)}>Stay with us</a>
          <a href="#story" onClick={() => setMobileMenu(false)}>Our story</a>
          <a href="#services" onClick={() => setMobileMenu(false)}>Experiences</a>
          <a href="#contact" onClick={() => setMobileMenu(false)}>Contact</a>
          {user?.role === 'CUSTOMER'
            ? <button className="nav-quiet" onClick={() => navigate('/customer')}>My account</button>
            : <button className="nav-quiet" onClick={() => setCustomerOpen(true)}>Guest sign in</button>}
          <button className="nav-quiet" onClick={() => setStaffOpen(true)}>Staff sign in</button>
        </nav>
        <a className="button button-gold header-book" href="#stay">Book your stay <ArrowRight size={15} /></a>
      </header>

      <main>
        <section className="hero" id="home">
          <div className="hero-image" />
          <div className="hero-content">
            <p className="eyebrow eyebrow-light"><span /> A WARM WELCOME IN THE HEART OF CAMBODIA</p>
            <h1>Find your calm<br />in <em>Phnom Penh.</em></h1>
            <p className="hero-copy">A thoughtful stay, a little Khmer hospitality, and a city waiting just outside your door.</p>
            <a className="hero-link" href="#story">Discover Angkor Hotel <ArrowRight size={16} /></a>
          </div>
          <div className="hero-index">PHNOM PENH · CAMBODIA</div>
          <div className="hero-caption">A QUIET CORNER OF PHNOM PENH</div>
        </section>

        <section className="booking-strip" id="stay">
          <form
            className="search-form"
            onSubmit={(event) => {
              event.preventDefault()
              void loadRooms()
            }}
          >
            <label className="search-field">
              <span><CalendarDays size={16} /> CHECK IN</span>
              <input type="date" min={today()} value={roomSearch.checkIn} onChange={(event) => setRoomSearch({ ...roomSearch, checkIn: event.target.value })} required />
            </label>
            <label className="search-field">
              <span><CalendarDays size={16} /> CHECK OUT</span>
              <input type="date" min={roomSearch.checkIn} value={roomSearch.checkOut} onChange={(event) => setRoomSearch({ ...roomSearch, checkOut: event.target.value })} required />
            </label>
            <label className="search-field guest-field">
              <span><Users size={16} /> GUESTS</span>
              <select value={roomSearch.guests} onChange={(event) => setRoomSearch({ ...roomSearch, guests: Number(event.target.value) })}>
                {[1, 2, 3, 4].map((guest) => <option key={guest} value={guest}>{guest} {guest === 1 ? 'guest' : 'guests'}</option>)}
              </select>
            </label>
            <button type="submit" className="button button-navy search-button">Find a room <ArrowRight size={16} /></button>
          </form>
        </section>

        <section className="rooms-section section-wrap">
          <div className="section-heading">
            <div>
              <p className="eyebrow">A PLACE TO REST WELL</p>
              <h2>Rooms made for <em>unwinding.</em></h2>
            </div>
            <p>Simple comforts, thoughtful details, and a good night's sleep. Find a space that feels like yours.</p>
          </div>
          {serviceError && <div className="notice notice-error"><CircleHelp size={18} /><span>{serviceError}<small>Check backend\.env and the API terminal, then refresh.</small></span></div>}
          {loadingRooms ? <div className="loading-state"><span className="spinner" /> Finding available rooms…</div> : null}
          {!loadingRooms && !serviceError && visibleRooms.length === 0 && (
            <div className="empty-state">
              <BedDouble size={26} />
              <h3>No matching rooms right now</h3>
              <p>Try different dates or a smaller group. We're happy to help you find a room.</p>
            </div>
          )}
          <div className="room-grid">
            {visibleRooms.slice(0, 3).map((room, index) => (
              <RoomCard key={room.id} room={room} index={index} onBook={() => setSelectedRoom(room)} />
            ))}
          </div>
          {visibleRooms.length > 3 && (
            <div className="more-rooms">
              <span>{visibleRooms.length - 3} more room{visibleRooms.length - 3 === 1 ? '' : 's'} available for these dates</span>
              <button onClick={() => document.getElementById('all-rooms')?.scrollIntoView({ behavior: 'smooth' })}>See all rooms <ArrowRight size={15} /></button>
            </div>
          )}
          {visibleRooms.length > 3 && (
            <div className="room-grid room-grid-extra" id="all-rooms">
              {visibleRooms.slice(3).map((room, index) => <RoomCard key={room.id} room={room} index={index + 3} onBook={() => setSelectedRoom(room)} />)}
            </div>
          )}
        </section>

        <section className="story-section" id="story">
          <div className="story-photo" role="img" aria-label="Warm, tranquil hotel interior" />
          <div className="story-copy">
            <p className="eyebrow">A PLACE WITH A POINT OF VIEW</p>
            <h2>Khmer warmth.<br /><em>City spirit.</em></h2>
            <p>Angkor Hotel is a small, welcoming base for discovering Phnom Penh. We believe good hospitality is in the details: a friendly hello, a comfortable room, and a team that knows the neighbourhood.</p>
            <a className="text-link" href="#services">A little more about us <ArrowRight size={15} /></a>
            <div className="story-stamp"><span>សួស្តី</span><small>WELCOME, ALWAYS</small></div>
          </div>
        </section>

        <section className="services-section section-wrap" id="services">
          <div className="section-heading">
            <div><p className="eyebrow">THE LITTLE THINGS</p><h2>Here to make it <em>easy.</em></h2></div>
            <p>Let us help with the details, so you can spend your time enjoying the city.</p>
          </div>
          <div className="service-grid">
            <ServiceCard icon={<Sparkles />} title="A fresh, quiet room" text="Daily housekeeping and the essentials for a comfortable stay." />
            <ServiceCard icon={<DoorOpen />} title="Local know-how" text="Our team can point you towards neighbourhood favourites and nearby sights." />
            <ServiceCard icon={<Wallet />} title="Simple, honest rates" text="Clear pricing from $25 a night, with no surprises at checkout." />
          </div>
        </section>

        <section className="guest-tools">
          <div className="guest-tool-card">
            <div className="guest-tool-icon"><Search size={20} /></div>
            <p className="eyebrow">ALREADY BOOKED?</p>
            <h3>Find your reservation</h3>
            <p>Look up your stay using the booking reference from your confirmation.</p>
            <BookingLookup onResult={setLookup} result={lookup} />
          </div>
          <div className="guest-tool-card guest-tool-dark">
            <div className="guest-tool-icon"><MessageSquareText size={20} /></div>
            <p className="eyebrow">WE'RE HERE TO HELP</p>
            <h3>Need something during your stay?</h3>
            <p>Request room service or share a note with our housekeeping team.</p>
            <CleaningRequest />
          </div>
        </section>

        <section className="review-section">
          <div><p className="eyebrow">A NOTE FROM YOU</p><h2>Share your <em>experience.</em></h2></div>
          <ReviewForm />
        </section>
      </main>
      <footer className="site-footer" id="contact">
        <div className="footer-top">
          <a className="brand brand-footer" href="#home"><span className="brand-mark">A</span><span><strong>ANGKOR</strong><small>HOTEL · PHNOM PENH</small></span></a>
          <p>Stay a little closer to the heart of Cambodia.</p>
          <div className="footer-contact"><span>PHNOM PENH, CAMBODIA</span><a href="#stay">Plan a reservation</a></div>
        </div>
        <div className="footer-bottom"><span>© {new Date().getFullYear()} Angkor Hotel. All rights reserved.</span><span>MADE WITH CARE IN CAMBODIA</span></div>
      </footer>

      {selectedRoom && (
        <BookingModal
          room={selectedRoom}
          dates={roomSearch}
          customer={user?.role === 'CUSTOMER' ? user : undefined}
          onClose={() => setSelectedRoom(null)}
          onSuccess={(result) => {
            setSelectedRoom(null)
            setBookingResult(result)
            void loadRooms()
          }}
        />
      )}
      {bookingResult && (
        <Modal title="Your request is received" onClose={() => setBookingResult(null)}>
          <div className="success-mark"><Check /></div>
          <p className="modal-lead">Thanks for choosing Angkor Hotel. Keep your reference to look up this booking.</p>
          <div className="reference-box"><span>BOOKING REFERENCE</span><strong>{bookingResult.reference}</strong></div>
          <p className="booking-total">{bookingResult.room} · {formatMoney(bookingResult.totalAmount)}</p>
          <p className="form-hint">Your reservation is pending confirmation. Payment is due at reception; no online payment has been taken.</p>
          <button className="button button-navy button-full" onClick={() => setBookingResult(null)}>Done</button>
        </Modal>
      )}
      {staffOpen && (
        <StaffLogin
          onClose={() => setStaffOpen(false)}
          onSuccess={(nextUser) => {
            setUser(nextUser)
            setStaffOpen(false)
          }}
        />
      )}
      {customerOpen && (
        <CustomerAuthModal
          onClose={() => setCustomerOpen(false)}
          onSuccess={(nextUser) => {
            setUser(nextUser)
            setCustomerOpen(false)
          }}
        />
      )}
    </div>
  )
}

function RoomCard({ room, index, onBook }: { room: Room; index: number; onBook: () => void }) {
  const image = room.imageUrl || [
    'https://images.unsplash.com/photo-1611892440504-42a792e24d32?auto=format&fit=crop&w=1100&q=85',
    'https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?auto=format&fit=crop&w=1100&q=85',
    'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=1100&q=85',
  ][index % 3]
  return (
    <article className="room-card">
      <div className="room-photo" style={{ backgroundImage: `url("${image}")` }}>
        <span className="room-type">{room.type}</span>
        {room.isAvailable === false && <span className="unavailable-label">Unavailable</span>}
      </div>
      <div className="room-card-body">
        <div className="room-title-row"><h3>{room.name}</h3><span className="room-number">ROOM {room.number}</span></div>
        <p>{room.description || 'A calm, comfortable room with everything you need to settle in.'}</p>
        <div className="amenity-list">{room.amenities.slice(0, 3).map((item) => <span key={item}>{item}</span>)}</div>
        <div className="room-card-bottom">
          <div><strong>{formatMoney(room.pricePerNight)}</strong><span> / night</span></div>
          <button className="text-link" disabled={room.isAvailable === false} onClick={onBook}>
            {room.isAvailable === false ? 'Choose dates' : 'Reserve room'} <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </article>
  )
}

function ServiceCard({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return <article className="service-card"><span className="service-icon">{icon}</span><h3>{title}</h3><p>{text}</p></article>
}

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-heading"><div><p className="eyebrow">ANGKOR HOTEL</p><h2>{title}</h2></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={19} /></button></div>
        {children}
      </section>
    </div>
  )
}

function BookingModal({ room, dates, customer, onClose, onSuccess }: {
  room: Room
  dates: { checkIn: string; checkOut: string; guests: number }
  customer?: StaffUser
  onClose: () => void
  onSuccess: (result: { reference: string; totalAmount: number; room: string }) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [occupants, setOccupants] = useState(Math.min(dates.guests, room.capacity))
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const form = new FormData(event.currentTarget)
    try {
      const booking = await api<{ reference: string; totalAmount: number; room: string }>('/bookings', {
        method: 'POST',
        body: JSON.stringify({
          roomId: room.id,
          guestName: form.get('guestName'),
          guestEmail: form.get('guestEmail'),
          guestPhone: form.get('guestPhone'),
          occupants,
          occupantGenders: form.getAll('occupantGenders').map(String),
          checkIn: dates.checkIn,
          checkOut: dates.checkOut,
          promotionCode: form.get('promotionCode') || undefined,
          specialNote: form.get('specialNote'),
        }),
      })
      onSuccess(booking)
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : 'Could not submit booking. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title="Request this room" onClose={onClose}>
      <p className="modal-lead">{room.name} · {formatMoney(room.pricePerNight)} per night · {dateLabel(dates.checkIn)} – {dateLabel(dates.checkOut)}</p>
      {error && <div className="form-error">{error}</div>}
      <form className="stack-form" onSubmit={submit}>
        <label>Full name<input name="guestName" autoComplete="name" defaultValue={customer?.fullName} required minLength={2} maxLength={120} /></label>
        <div className="form-row">
          <label>Email address<input name="guestEmail" type="email" autoComplete="email" defaultValue={customer?.email} required /></label>
          <label>Phone<input name="guestPhone" type="tel" autoComplete="tel" required minLength={5} /></label>
        </div>
        <label>Guests<select name="occupants" value={occupants} onChange={(event) => setOccupants(Number(event.currentTarget.value))}>{Array.from({ length: room.capacity }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1} {i === 0 ? 'guest' : 'guests'}</option>)}</select></label>
        <fieldset className="guest-gender-fields">
          <legend>Gender for each guest</legend>
          <p className="form-hint">Choose one for everyone staying in the room. “Prefer not to say” is available.</p>
          {Array.from({ length: occupants }, (_, index) => (
            <label key={index}>Guest {index + 1}
              <select name="occupantGenders" defaultValue="" required>
                <option value="" disabled>Select gender</option>
                {occupantGenderOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
          ))}
        </fieldset>
        <label>Promotion code <span className="optional">(optional)</span><input name="promotionCode" maxLength={24} /></label>
        <label>Note for the hotel <span className="optional">(optional)</span><textarea name="specialNote" rows={2} maxLength={1000} placeholder="Arrival time or a special request" /></label>
        <div className="form-hint">This submits a reservation request. You will pay at reception after the hotel confirms your booking.</div>
        <button className="button button-navy button-full" disabled={busy}>{busy ? 'Sending request…' : 'Request this room'} <ArrowRight size={15} /></button>
      </form>
    </Modal>
  )
}

function BookingLookup({ onResult, result }: { onResult: (booking: Booking | null) => void; result: Booking | null }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const form = new FormData(event.currentTarget)
    try {
      const query = new URLSearchParams({ reference: String(form.get('reference')), email: String(form.get('email')) })
      onResult(await api<Booking>(`/bookings/lookup?${query}`))
    } catch (reason) {
      onResult(null)
      setError(reason instanceof ApiError ? reason.message : 'Unable to find your booking.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <form className="inline-form lookup-form" onSubmit={submit}>
        <input name="reference" aria-label="Booking reference" placeholder="Booking reference" required />
        <input name="email" type="email" aria-label="Email address" placeholder="Email address" required />
        <button className="button button-navy" disabled={busy}>{busy ? 'Looking…' : 'Look up'}</button>
      </form>
      {error && <p className="inline-error">{error}</p>}
      {result && <p className="lookup-result"><Check size={15} /> {result.reference}: {result.status.replaceAll('_', ' ').toLowerCase()} · Room {result.room.number}</p>}
    </>
  )
}

function CleaningRequest() {
  const [message, setMessage] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    try {
      await api('/housekeeping/request', {
        method: 'POST',
        body: JSON.stringify({ reference: form.get('reference'), email: form.get('email'), note: form.get('note') }),
      })
      setMessage('Your request has been sent to housekeeping.')
      formElement.reset()
    } catch (reason) {
      setMessage(reason instanceof ApiError ? reason.message : 'Unable to submit your request.')
    }
  }
  return (
    <>
      <form className="inline-form guest-service-form" onSubmit={submit}>
        <input name="reference" aria-label="Booking reference" placeholder="Booking reference" required />
        <input name="email" type="email" aria-label="Email address" placeholder="Booking email" required />
        <input name="note" aria-label="Request note" placeholder="What can we help with?" maxLength={500} required />
        <button className="button button-gold">Send request <ArrowRight size={15} /></button>
      </form>
      {message && <p className="guest-message"><Check size={15} />{message}</p>}
    </>
  )
}

function ReviewForm() {
  const [message, setMessage] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    try {
      const result = await api<{ message: string }>('/reviews', {
        method: 'POST',
        body: JSON.stringify({
          guestName: form.get('guestName'),
          email: form.get('email'),
          rating: Number(form.get('rating')),
          message: form.get('message'),
        }),
      })
      setMessage(result.message)
      formElement.reset()
    } catch (reason) {
      setMessage(reason instanceof ApiError ? reason.message : 'Unable to send feedback.')
    }
  }
  return (
    <form className="review-form" onSubmit={submit}>
      <div className="form-row">
        <input name="guestName" aria-label="Your name" placeholder="Your name" required />
        <input name="email" type="email" aria-label="Email" placeholder="Email address" required />
        <select name="rating" aria-label="Rating" defaultValue="5"><option value="5">★★★★★ — Loved it</option><option value="4">★★★★ — Very good</option><option value="3">★★★ — Good</option><option value="2">★★ — Could be better</option><option value="1">★ — Needs work</option></select>
      </div>
      <textarea name="message" rows={3} minLength={10} maxLength={2000} placeholder="Tell us about your stay…" required />
      <div className="review-submit"><span>{message}</span><button className="button button-navy">Share feedback <ArrowRight size={15} /></button></div>
    </form>
  )
}

function StaffLogin({ onClose, onSuccess }: { onClose: () => void; onSuccess: (user: StaffUser) => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const form = new FormData(event.currentTarget)
    try {
      const result = await api<{ user: StaffUser }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: form.get('email'), password: form.get('password') }),
      })
      if (result.user.role === 'CUSTOMER') {
        setError('This is a guest account. Please use Guest sign in.')
        return
      }
      onSuccess(result.user)
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : 'Sign in failed.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title="Team sign in" onClose={onClose}>
      <p className="modal-lead">For Angkor Hotel team members. Sign in with the account created by your administrator.</p>
      {error && <div className="form-error">{error}</div>}
      <form className="stack-form" onSubmit={submit}>
        <label>Work email<input name="email" type="email" autoComplete="username" required /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
        <button className="button button-navy button-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'} <ArrowRight size={15} /></button>
      </form>
    </Modal>
  )
}

function CustomerAuthModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: (user: StaffUser) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const form = new FormData(event.currentTarget)
    const endpoint = mode === 'register' ? '/auth/register' : '/auth/login'
    const body = {
      email: form.get('email'),
      password: form.get('password'),
      ...(mode === 'register' ? { fullName: form.get('fullName') } : {}),
    }
    try {
      const result = await api<{ user: StaffUser }>(endpoint, { method: 'POST', body: JSON.stringify(body) })
      if (result.user.role !== 'CUSTOMER') {
        setError('This is a staff account. Please use Team sign in.')
        return
      }
      onSuccess(result.user)
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : 'Guest account sign in failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={mode === 'register' ? 'Create a guest account' : 'Guest sign in'} onClose={onClose}>
      <p className="modal-lead">Create an account to keep your reservations and stay requests together.</p>
      <div className="account-mode-tabs">
        <button className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError('') }}>Sign in</button>
        <button className={mode === 'register' ? 'active' : ''} onClick={() => { setMode('register'); setError('') }}>Create account</button>
      </div>
      {error && <div className="form-error">{error}</div>}
      <form className="stack-form" onSubmit={submit}>
        {mode === 'register' && <label>Full name<input name="fullName" autoComplete="name" required minLength={2} maxLength={120} /></label>}
        <label>Email address<input name="email" type="email" autoComplete="email" required /></label>
        <label>Password<input name="password" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} minLength={mode === 'register' ? 12 : undefined} required /></label>
        {mode === 'register' && <small className="form-hint">Use at least 12 characters. Guest registration never creates staff or administrator accounts.</small>}
        <button className="button button-navy button-full" disabled={busy}>{busy ? 'Please wait…' : mode === 'register' ? 'Create account' : 'Sign in'} <ArrowRight size={15} /></button>
      </form>
    </Modal>
  )
}

function CustomerApp({ user, onLogout, onBrowse, onUserUpdated }: {
  user: StaffUser
  onLogout: () => void
  onBrowse: () => void
  onUserUpdated: (user: StaffUser) => void
}) {
  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [editingAccount, setEditingAccount] = useState(false)

  useEffect(() => {
    setLoading(true)
    setError('')
    void api<Booking[]>('/bookings/mine')
      .then(setBookings)
      .catch((reason: unknown) => setError(reason instanceof ApiError ? reason.message : 'Your reservations could not be loaded.'))
      .finally(() => setLoading(false))
  }, [refreshKey])

  return (
    <div className="staff-shell customer-shell">
      <aside className="staff-sidebar">
        <a className="brand staff-brand" href="/stay">
          <span className="brand-mark">A</span><span><strong>ANGKOR</strong><small>GUEST ACCOUNT</small></span>
        </a>
        <div className="staff-sidebar-caption">YOUR STAY</div>
        <nav className="staff-nav">
          <button className="active" onClick={() => setRefreshKey((key) => key + 1)}><CalendarDays /><span>My reservations</span><ChevronRight className="nav-chevron" /></button>
          <button onClick={onBrowse}><BedDouble /><span>Find a room</span><ArrowRight className="nav-chevron" /></button>
          <button onClick={() => setEditingAccount(true)}><Users /><span>My account</span><ArrowRight className="nav-chevron" /></button>
        </nav>
        <div className="sidebar-bottom">
          <div className="staff-user-avatar">{user.fullName.charAt(0).toUpperCase()}</div>
          <div className="staff-user-details"><strong>{user.fullName}</strong><span>Guest account</span></div>
          <button className="sidebar-logout" onClick={onLogout} aria-label="Sign out"><LogOut size={17} /></button>
        </div>
      </aside>
      <main className="staff-main">
        <header className="staff-topbar">
          <div><span className="staff-breadcrumb">ANGKOR HOTEL <ChevronRight size={13} /> GUEST ACCOUNT</span><h1>My reservations</h1></div>
          <div className="staff-top-actions">
            <button className="button button-outline" onClick={onBrowse}>Book a stay <ArrowRight size={14} /></button>
            <button className="button button-outline" onClick={onLogout}>Sign out</button>
          </div>
        </header>
        <div className="staff-content">
          {notice && <button className="staff-notice" onClick={() => setNotice('')}><Check size={16} />{notice}<X size={15} /></button>}
          <div className="welcome-strip"><div><span className="eyebrow">WELCOME BACK</span><p>Your reservations and in-stay requests are listed here.</p></div><div className="welcome-icon"><CalendarDays /></div></div>
          {error && <ErrorPanel message={error} />}
          {loading && <PageLoading />}
          {!loading && !error && !bookings.length && <EmptyState title="No reservations yet" detail="Browse available rooms to plan your stay." />}
          {!loading && !error && bookings.length > 0 && (
            <div className="customer-bookings">
              {bookings.map((booking) => (
                <article className="customer-booking-card" key={booking.id}>
                  <div className="customer-booking-heading">
                    <div><span className="eyebrow">{booking.reference}</span><h2>{booking.room.name || `Room ${booking.room.number}`}</h2></div>
                    <StatusPill value={booking.status} />
                  </div>
                  <div className="customer-booking-details">
                    <span>Room {booking.room.number}</span>
                    <span>{occupantSummary(booking)}</span>
                    <span>{dateLabel(booking.checkIn)} – {dateLabel(booking.checkOut)}</span>
                    <strong>{formatMoney(booking.totalAmount)}</strong>
                  </div>
                  {booking.status === 'CHECKED_IN' && (
                    <CustomerCleaningRequest booking={booking} onSent={(message) => { setNotice(message); setRefreshKey((key) => key + 1) }} />
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </main>
      {editingAccount && <CustomerProfileModal user={user} onClose={() => setEditingAccount(false)} onSaved={(nextUser) => { onUserUpdated(nextUser); setEditingAccount(false); setNotice('Account details updated.') }} />}
    </div>
  )
}

function CustomerCleaningRequest({ booking, onSent }: { booking: Booking; onSent: (message: string) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    try {
      await api('/housekeeping/request', {
        method: 'POST',
        body: JSON.stringify({ reference: booking.reference, email: booking.guestEmail, note: form.get('note') }),
      })
      onSent('Housekeeping request sent.')
      formElement.reset()
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : 'Request could not be sent.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="customer-cleaning-form" onSubmit={submit}>
      <input name="note" aria-label="Housekeeping request" placeholder="Request towels, cleaning, or other help" maxLength={500} required />
      <button className="button button-outline" disabled={busy}>{busy ? 'Sending…' : 'Request housekeeping'} <ArrowRight size={14} /></button>
      {error && <p className="inline-error">{error}</p>}
    </form>
  )
}

function CustomerProfileModal({ user, onClose, onSaved }: { user: StaffUser; onClose: () => void; onSaved: (user: StaffUser) => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const form = new FormData(event.currentTarget)
    const newPassword = String(form.get('newPassword') || '')
    try {
      const result = await api<{ user: StaffUser }>('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: form.get('fullName'),
          ...(newPassword ? { currentPassword: form.get('currentPassword'), newPassword } : {}),
        }),
      })
      onSaved(result.user)
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : 'Account details could not be updated.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title="Manage your account" onClose={onClose}>
      {error && <div className="form-error">{error}</div>}
      <form className="stack-form" onSubmit={submit}>
        <label>Full name<input name="fullName" defaultValue={user.fullName} minLength={2} maxLength={120} required /></label>
        <label>Email address<input value={user.email} readOnly /></label>
        <label>Current password <span className="optional">(required to change password)</span><input name="currentPassword" type="password" autoComplete="current-password" /></label>
        <label>New password <span className="optional">(optional, at least 12 characters)</span><input name="newPassword" type="password" autoComplete="new-password" minLength={12} /></label>
        <button className="button button-navy button-full" disabled={busy}>{busy ? 'Saving…' : 'Save account'} <ArrowRight size={15} /></button>
      </form>
    </Modal>
  )
}

type StaffPage = 'overview' | 'rooms' | 'bookings' | 'housekeeping' | 'finance' | 'employees' | 'feedback' | 'promotions'
type FinanceTransaction = {
  id: string
  type: 'INCOME' | 'EXPENSE'
  category: string
  description: string
  amount: string | number
  occurredAt: string
  recordedBy: { fullName: string }
}
type FinancePayment = { id: string; reference: string; roomNumber: string; method: string; status: string; amount: string | number; receivedAt: string | null; createdAt: string }
type PaymentBooking = { id: string; reference: string; roomNumber: string; totalAmount: string | number; paidAmount: string | number; balance: string | number }
type CleaningTask = {
  id: string
  status: string
  note: string | null
  createdAt: string
  room: { number: string; name: string; status: string }
  booking: { reference: string; guestName?: string; checkOut: string } | null
  assignedTo: { id: string; fullName: string } | null
}
type Employee = StaffUser & { active: boolean; createdAt: string }
type Review = { id: string; guestName: string; email: string; rating: number; message: string; response: string | null; resolved: boolean; createdAt: string }

const staffNavigation: { page: StaffPage; label: string; icon: ReactNode; roles: string[] }[] = [
  { page: 'overview', label: 'Overview', icon: <Building2 />, roles: ['ADMIN', 'HOTEL_MANAGER', 'RECEPTIONIST', 'HOUSEKEEPING', 'FINANCE'] },
  { page: 'rooms', label: 'Rooms', icon: <BedDouble />, roles: ['ADMIN', 'HOTEL_MANAGER', 'RECEPTIONIST'] },
  { page: 'bookings', label: 'Reservations', icon: <CalendarDays />, roles: ['ADMIN', 'HOTEL_MANAGER', 'RECEPTIONIST'] },
  { page: 'housekeeping', label: 'Housekeeping', icon: <Sparkles />, roles: ['ADMIN', 'HOTEL_MANAGER', 'RECEPTIONIST', 'HOUSEKEEPING'] },
  { page: 'finance', label: 'Finance', icon: <Wallet />, roles: ['ADMIN', 'HOTEL_MANAGER', 'FINANCE'] },
  { page: 'employees', label: 'Team', icon: <Users />, roles: ['ADMIN', 'HOTEL_MANAGER'] },
  { page: 'feedback', label: 'Guest feedback', icon: <MessageSquareText />, roles: ['ADMIN', 'HOTEL_MANAGER', 'RECEPTIONIST'] },
  { page: 'promotions', label: 'Promotions', icon: <Tag />, roles: ['ADMIN'] },
]

function StaffApp({ user, onLogout }: { user: StaffUser; onLogout: () => void }) {
  const [page, setPage] = useState<StaffPage>('overview')
  const [notice, setNotice] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const nav = staffNavigation.filter((item) => item.roles.includes(user.role))
  const labels: Record<StaffPage, string> = {
    overview: {
      ADMIN: 'Admin dashboard',
      HOTEL_MANAGER: 'Manager dashboard',
      RECEPTIONIST: 'Front desk dashboard',
      HOUSEKEEPING: 'Housekeeping dashboard',
      FINANCE: 'Finance dashboard',
      CUSTOMER: 'Guest dashboard',
    }[user.role],
    rooms: 'Rooms',
    bookings: 'Reservations',
    housekeeping: 'Housekeeping',
    finance: 'Finance',
    employees: 'Team management',
    feedback: 'Guest feedback',
    promotions: 'Promotions',
  }

  return (
    <div className="staff-shell">
      <aside className="staff-sidebar">
        <a className="brand staff-brand" href="#" onClick={(event) => { event.preventDefault(); setPage('overview') }}>
          <span className="brand-mark">A</span><span><strong>ANGKOR</strong><small>HOTEL MANAGEMENT</small></span>
        </a>
        <div className="staff-sidebar-caption">HOTEL OPERATIONS</div>
        <nav className="staff-nav">
          {nav.map((item) => (
            <button key={item.page} className={page === item.page ? 'active' : ''} onClick={() => setPage(item.page)}>
              {item.icon}<span>{item.label}</span>{page === item.page && <ChevronRight className="nav-chevron" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="staff-user-avatar">{user.fullName.charAt(0).toUpperCase()}</div>
          <div className="staff-user-details"><strong>{user.fullName}</strong><span>{user.role.toLowerCase().replace('_', ' ')}</span></div>
          <button className="sidebar-logout" onClick={onLogout} aria-label="Sign out"><LogOut size={17} /></button>
        </div>
      </aside>
      <main className="staff-main">
        <header className="staff-topbar">
          <div><span className="staff-breadcrumb">ANGKOR HOTEL <ChevronRight size={13} /> OPERATIONS</span><h1>{labels[page]}</h1></div>
          <div className="staff-top-actions">
            <span className="staff-date">{new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'Asia/Phnom_Penh' }).format(new Date())}</span>
            <button className="icon-button" onClick={() => setRefreshKey((key) => key + 1)} aria-label="Refresh data"><RefreshCw size={17} /></button>
            <button className="button button-outline" onClick={onLogout}>Sign out</button>
          </div>
        </header>
        <div className="staff-content">
          {notice && <button className="staff-notice" onClick={() => setNotice('')}><Check size={16} />{notice}<X size={15} /></button>}
          {page === 'overview' && <DashboardPage role={user.role} fullName={user.fullName} refreshKey={refreshKey} onOpenPage={setPage} />}
          {page === 'rooms' && <RoomsPage role={user.role} refreshKey={refreshKey} onNotify={setNotice} />}
          {page === 'bookings' && <BookingsPage role={user.role} refreshKey={refreshKey} onNotify={setNotice} />}
          {page === 'housekeeping' && <HousekeepingPage user={user} refreshKey={refreshKey} onNotify={setNotice} />}
          {page === 'finance' && <FinancePage role={user.role} refreshKey={refreshKey} onNotify={setNotice} />}
          {page === 'employees' && <EmployeesPage role={user.role} refreshKey={refreshKey} onNotify={setNotice} />}
          {page === 'feedback' && <FeedbackPage role={user.role} refreshKey={refreshKey} onNotify={setNotice} />}
          {page === 'promotions' && <PromotionsPage refreshKey={refreshKey} onNotify={setNotice} />}
        </div>
      </main>
    </div>
  )
}

function DashboardPage({ role, fullName, refreshKey, onOpenPage }: { role: AccountRole; fullName: string; refreshKey: number; onOpenPage: (page: StaffPage) => void }) {
  const [data, setData] = useState<Dashboard | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    void api<Dashboard>('/dashboard').then(setData).catch((reason: unknown) => setError(reason instanceof ApiError ? reason.message : 'Dashboard could not be loaded.'))
  }, [refreshKey])

  if (error) return <ErrorPanel message={error} />
  if (!data) return <PageLoading />
  const canViewGuests = role === 'ADMIN' || role === 'HOTEL_MANAGER' || role === 'RECEPTIONIST'
  const canViewFinance = role === 'ADMIN' || role === 'HOTEL_MANAGER' || role === 'FINANCE'
  const cards = role === 'ADMIN' || role === 'HOTEL_MANAGER'
    ? [
        { label: 'Rooms available', value: data.rooms.available, icon: <DoorOpen />, tone: 'green', sub: `of ${data.rooms.total} active rooms` },
        { label: 'Occupied tonight', value: data.rooms.occupied, icon: <BedDouble />, tone: 'blue', sub: `${data.guestsInHouse} guests in-house` },
        { label: 'Check-ins today', value: data.checkInsToday, icon: <ArrowDownRight />, tone: 'gold', sub: `${data.rooms.reserved} rooms reserved` },
        { label: 'Check-outs today', value: data.checkOutsToday, icon: <ArrowUpRight />, tone: 'violet', sub: 'Guests departing today' },
        { label: 'Rooms to clean', value: data.rooms.cleaning, icon: <Sparkles />, tone: 'violet', sub: `${data.rooms.maintenance} under maintenance` },
        { label: 'Total reservations', value: data.totalBookings, icon: <CalendarDays />, tone: 'blue', sub: 'All-time booking records' },
      ]
    : role === 'FINANCE'
      ? [
          { label: 'Income this month', value: formatMoney(data.finances?.monthIncome ?? 0), icon: <ArrowUpRight />, tone: 'green', sub: 'Recorded income' },
          { label: 'Expenses this month', value: formatMoney(data.finances?.monthExpenses ?? 0), icon: <ArrowDownRight />, tone: 'gold', sub: 'Recorded expenses' },
          { label: 'Operating surplus', value: formatMoney(data.finances?.operatingSurplus ?? 0), icon: <DollarSign />, tone: 'blue', sub: 'Income less expenses' },
          { label: 'Total reservations', value: data.totalBookings, icon: <CalendarDays />, tone: 'violet', sub: 'All-time booking records' },
        ]
      : role === 'HOUSEKEEPING'
        ? [
            { label: 'Open cleaning tasks', value: data.openCleaningTasks, icon: <Sparkles />, tone: 'violet', sub: 'Assigned and pending tasks' },
            { label: 'Rooms to clean', value: data.rooms.cleaning, icon: <BedDouble />, tone: 'gold', sub: 'Awaiting room turnover' },
            { label: 'Maintenance rooms', value: data.rooms.maintenance, icon: <ClipboardList />, tone: 'blue', sub: 'Reported out of service' },
            { label: 'Available rooms', value: data.rooms.available, icon: <DoorOpen />, tone: 'green', sub: 'Ready for guests' },
          ]
    : [
        { label: 'Check-ins today', value: data.checkInsToday, icon: <ArrowDownRight />, tone: 'gold', sub: `${data.rooms.reserved} rooms reserved` },
        { label: 'Check-outs today', value: data.checkOutsToday, icon: <ArrowUpRight />, tone: 'violet', sub: 'Guests departing today' },
        { label: 'Rooms available', value: data.rooms.available, icon: <DoorOpen />, tone: 'green', sub: `of ${data.rooms.total} active rooms` },
        { label: 'Occupied tonight', value: data.rooms.occupied, icon: <BedDouble />, tone: 'blue', sub: `${data.guestsInHouse} guests in-house` },
      ]
  const dashboardCopy: Record<AccountRole, { eyebrow: string; message: string }> = {
    ADMIN: { eyebrow: 'ADMINISTRATOR OVERVIEW', message: `Welcome back, ${fullName}. Here’s your hotel at a glance.` },
    HOTEL_MANAGER: { eyebrow: 'HOTEL MANAGEMENT', message: 'Monitor team activity, guest stays, occupancy and financial reports.' },
    RECEPTIONIST: { eyebrow: 'FRONT DESK', message: 'Today’s arrivals, departures and room availability.' },
    HOUSEKEEPING: { eyebrow: 'HOUSEKEEPING OPERATIONS', message: 'Your assigned cleaning tasks and room maintenance status.' },
    FINANCE: { eyebrow: 'FINANCIAL OPERATIONS', message: 'Recorded income, expenses, payments and operating surplus.' },
    CUSTOMER: { eyebrow: 'GUEST ACCOUNT', message: 'Your reservations and stay requests.' },
  }
  return (
    <>
      <div className="welcome-strip"><div><span className="eyebrow">{dashboardCopy[role].eyebrow}</span><p>{dashboardCopy[role].message}</p></div><div className="welcome-icon"><Building2 /></div></div>
      <div className={role === 'ADMIN' || role === 'HOTEL_MANAGER' ? 'metric-grid admin-metrics' : 'metric-grid'}>
        {cards.map((card) => <article className="metric-card" key={card.label}><span className={`metric-icon ${card.tone}`}>{card.icon}</span><span className="metric-label">{card.label}</span><strong>{card.value}</strong><small>{card.sub}</small></article>)}
      </div>
      <div className="dashboard-grid">
        {canViewFinance && data.finances && (
          <section className="staff-panel revenue-panel">
            <div className="panel-heading"><div><span className="eyebrow">RECORDED TRANSACTIONS</span><h2>Financial overview</h2></div><button className="text-link" onClick={() => onOpenPage('finance')}>View ledger <ArrowRight size={14} /></button></div>
            <div className="finance-summary">
              <div><span>Income this month</span><strong>{formatMoney(data.finances.monthIncome)}</strong></div>
              <div><span>Expenses this month</span><strong>{formatMoney(data.finances.monthExpenses)}</strong></div>
              <div><span>Operating surplus</span><strong className={data.finances.operatingSurplus < 0 ? 'negative' : ''}>{formatMoney(data.finances.operatingSurplus)}</strong><small>Before taxes, financing, depreciation and excluded costs</small></div>
            </div>
            <div className="chart-area">
              {data.revenueChart.some((point) => point.income > 0 || point.expenses > 0) ? (
                <Suspense fallback={<div className="chart-empty">Loading chart…</div>}>
                  <RevenueChart data={data.revenueChart} />
                </Suspense>
              ) : <div className="chart-empty">Your actual income and expense entries will appear here.</div>}
            </div>
          </section>
        )}
        {canViewGuests && <section className="staff-panel recent-panel">
          <div className="panel-heading"><div><span className="eyebrow">LATEST ACTIVITY</span><h2>Recent reservations</h2></div><button className="text-link" onClick={() => onOpenPage('bookings')}>All reservations <ArrowRight size={14} /></button></div>
          {data.recentBookings.length ? <div className="compact-list">{data.recentBookings.slice(0, 5).map((booking) => (
            <div className="compact-row" key={booking.id}><div className="room-dot"><BedDouble size={16} /></div><div className="compact-main"><strong>{booking.guestName}</strong><span>{booking.reference} · Room {booking.room.number}</span></div><StatusPill value={booking.status} /></div>
          ))}</div> : <EmptyState title="No reservations yet" detail="New website reservations will be listed here." />}
          <div className="panel-divider" />
          <div className="panel-subheading"><ClipboardList size={16} /><span>RECENT TEAM ACTIVITY</span></div>
          {data.recentActivity.length ? data.recentActivity.slice(0, 4).map((item) => <div className="activity-row" key={item.id}><span className="activity-dot" /><span><b>{item.user?.fullName ?? 'Team member'}</b> {item.action.replaceAll('.', ' ')}</span><time>{new Date(item.createdAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</time></div>) : <p className="muted-copy">Team actions will appear here as they are recorded.</p>}
        </section>}
        {!canViewGuests && <ActivityPanel items={data.recentActivity} />}
      </div>
      <div className="quick-actions"><span className="eyebrow">QUICK ACTIONS</span><div>
        {canViewGuests && <button onClick={() => onOpenPage('bookings')}><CalendarDays /> {role === 'HOTEL_MANAGER' ? 'View reservations' : 'Manage reservations'} <ArrowRight /></button>}
        {role !== 'FINANCE' && <button onClick={() => onOpenPage('housekeeping')}><Sparkles /> {role === 'HOUSEKEEPING' ? 'View assigned tasks' : 'Open housekeeping'} <ArrowRight /></button>}
        {canViewFinance && <button onClick={() => onOpenPage('finance')}><DollarSign /> {role === 'HOTEL_MANAGER' ? 'View financial reports' : 'Record a transaction'} <ArrowRight /></button>}
        {role === 'ADMIN' && <button onClick={() => onOpenPage('rooms')}><BedDouble /> Manage rooms <ArrowRight /></button>}
        {role === 'HOTEL_MANAGER' && <button onClick={() => onOpenPage('rooms')}><BedDouble /> View rooms <ArrowRight /></button>}
        {role === 'ADMIN' && <button onClick={() => onOpenPage('employees')}><Users /> Manage team <ArrowRight /></button>}
        {role === 'HOTEL_MANAGER' && <button onClick={() => onOpenPage('employees')}><Users /> View team <ArrowRight /></button>}
        {role === 'ADMIN' && <button onClick={() => onOpenPage('promotions')}><Tag /> Manage promotions <ArrowRight /></button>}
      </div></div>
    </>
  )
}

function ActivityPanel({ items }: { items: Dashboard['recentActivity'] }) {
  return (
    <section className="staff-panel recent-panel">
      <div className="panel-heading"><div><span className="eyebrow">LATEST ACTIVITY</span><h2>Recent team activity</h2></div></div>
      {items.length ? items.map((item) => <div className="activity-row" key={item.id}><span className="activity-dot" /><span><b>{item.user?.fullName ?? 'Team member'}</b> {item.action.replaceAll('.', ' ')}</span><time>{new Date(item.createdAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</time></div>) : <p className="muted-copy">Team actions will appear here as they are recorded.</p>}
    </section>
  )
}
function RoomsPage({ role, refreshKey, onNotify }: { role: AccountRole; refreshKey: number; onNotify: (message: string) => void }) {
  const [rooms, setRooms] = useState<Room[]>([])
  const [error, setError] = useState('')
  const [showForm, setShowForm] = useState(false)
  async function load() {
    try { setRooms(await api<Room[]>('/rooms')) } catch (reason) { setError(reason instanceof ApiError ? reason.message : 'Rooms could not be loaded.') }
  }
  useEffect(() => { void load() }, [refreshKey])

  async function toggleMaintenance(room: Room) {
    const status = room.status === 'MAINTENANCE' ? 'AVAILABLE' : 'MAINTENANCE'
    try {
      await api(`/rooms/${room.id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) })
      onNotify(`Room ${room.number} marked ${status.toLowerCase()}.`)
      await load()
    } catch (reason) { onNotify(reason instanceof ApiError ? reason.message : 'Room status could not be updated.') }
  }
  return (
    <PageFrame eyebrow="INVENTORY AND STATUS" title="Room list" action={role === 'ADMIN' ? <button className="button button-navy" onClick={() => setShowForm(true)}><Plus size={16} /> Add a room</button> : undefined}>
      {error && <ErrorPanel message={error} />}
      <div className="table-card"><table><thead><tr><th>ROOM</th><th>TYPE</th><th>CAPACITY</th><th>PRICE / NIGHT</th><th>STATUS</th>{role !== 'HOTEL_MANAGER' && <th>ACTION</th>}</tr></thead><tbody>
        {rooms.map((room) => <tr key={room.id}><td><strong>{room.number}</strong><small>{room.name}</small></td><td>{room.type}</td><td>{room.capacity} guests</td><td>{formatMoney(room.pricePerNight)}</td><td><StatusPill value={room.status} /></td>{role !== 'HOTEL_MANAGER' && <td><button className="table-action" onClick={() => void toggleMaintenance(room)}>{room.status === 'MAINTENANCE' ? 'Return to service' : 'Maintenance'}</button></td>}</tr>)}
      </tbody></table>{!rooms.length && !error && <EmptyState title="No rooms found" detail="Add hotel rooms to make them bookable." />}</div>
      {showForm && <AddRoomModal onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); onNotify('Room added.'); void load() }} />}
    </PageFrame>
  )
}

function AddRoomModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    const form = new FormData(event.currentTarget)
    try {
      await api('/rooms', { method: 'POST', body: JSON.stringify({
        number: form.get('number'), name: form.get('name'), type: form.get('type'),
        description: form.get('description'), pricePerNight: Number(form.get('pricePerNight')),
        capacity: Number(form.get('capacity')), amenities: String(form.get('amenities')).split(',').map((item) => item.trim()).filter(Boolean),
        imageUrl: form.get('imageUrl') || undefined,
      }) })
      onSaved()
    } catch (reason) { setError(reason instanceof ApiError ? reason.message : 'Unable to add room.') }
    finally { setBusy(false) }
  }
  return <Modal title="Add a room" onClose={onClose}>{error && <div className="form-error">{error}</div>}<form className="stack-form" onSubmit={submit}><div className="form-row"><label>Room number<input name="number" required /></label><label>Room type<input name="type" placeholder="Standard" required /></label></div><label>Display name<input name="name" placeholder="Standard Room" required /></label><div className="form-row"><label>Price per night ($)<input name="pricePerNight" type="number" min="1" step="0.01" required /></label><label>Capacity<input name="capacity" type="number" min="1" max="12" defaultValue="2" required /></label></div><label>Amenities <span className="optional">(comma separated)</span><input name="amenities" placeholder="Wi-Fi, Air conditioning" /></label><label>Photo URL <span className="optional">(optional)</span><input name="imageUrl" type="url" /></label><label>Description<textarea name="description" rows={2} /></label><button className="button button-navy button-full" disabled={busy}>{busy ? 'Saving…' : 'Save room'} <ArrowRight size={15} /></button></form></Modal>
}

function BookingsPage({ role, refreshKey, onNotify }: { role: AccountRole; refreshKey: number; onNotify: (message: string) => void }) {
  const [bookings, setBookings] = useState<Booking[]>([])
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const canManage = role === 'ADMIN' || role === 'RECEPTIONIST'
  async function load(search = query) {
    try {
      const params = search ? `?search=${encodeURIComponent(search)}` : ''
      setBookings(await api<Booking[]>(`/bookings${params}`))
      setError('')
    } catch (reason) { setError(reason instanceof ApiError ? reason.message : 'Reservations could not be loaded.') }
  }
  useEffect(() => { void load('') }, [refreshKey])
  async function setStatus(booking: Booking, status: string) {
    try {
      await api(`/bookings/${booking.id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) })
      onNotify(`Reservation ${booking.reference} updated.`)
      await load()
    } catch (reason) { onNotify(reason instanceof ApiError ? reason.message : 'Reservation could not be updated.') }
  }
  async function collectCash(booking: Booking) {
    const amount = window.prompt(`Cash amount received for ${booking.reference} (USD):`, String(booking.totalAmount))
    if (!amount) return
    try {
      await api(`/bookings/${booking.id}/payments`, { method: 'POST', body: JSON.stringify({ amount: Number(amount) }) })
      onNotify('Cash payment recorded in the finance ledger.')
      await load()
    } catch (reason) { onNotify(reason instanceof ApiError ? reason.message : 'Payment could not be recorded.') }
  }
  return (
    <PageFrame eyebrow="GUEST STAYS" title="Reservations" action={<form className="staff-search" onSubmit={(event) => { event.preventDefault(); void load() }}><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name or reference" /><button aria-label="Search"><ArrowRight size={15} /></button></form>}>
      {error && <ErrorPanel message={error} />}
      <div className="table-card"><table><thead><tr><th>GUEST</th><th>ROOM</th><th>DATES</th><th>AMOUNT</th><th>STATUS</th>{canManage && <th>ACTIONS</th>}</tr></thead><tbody>
        {bookings.map((booking) => {
          const paid = booking.payments?.filter((payment) => payment.status === 'PAID').reduce((sum, payment) => sum + Number(payment.amount), 0) ?? 0
          return <tr key={booking.id}><td><strong>{booking.guestName}</strong><small>{booking.reference}<br />{booking.guestEmail}</small></td><td>Room {booking.room.number}<small>{occupantSummary(booking)}</small></td><td>{dateLabel(booking.checkIn)}<small>to {dateLabel(booking.checkOut)}</small></td><td><strong>{formatMoney(booking.totalAmount)}</strong><small>Paid {formatMoney(paid)}</small></td><td><StatusPill value={booking.status} /></td>{canManage && <td><div className="table-actions">{booking.status === 'PENDING' && <button className="table-action" onClick={() => void setStatus(booking, 'CONFIRMED')}>Confirm</button>}{booking.status === 'CONFIRMED' && <button className="table-action" onClick={() => void setStatus(booking, 'CHECKED_IN')}>Check in</button>}{booking.status === 'CHECKED_IN' && <button className="table-action" onClick={() => void setStatus(booking, 'CHECKED_OUT')}>Check out</button>}{!['CHECKED_OUT', 'CANCELLED'].includes(booking.status) && <button className="table-action table-action-secondary" onClick={() => void collectCash(booking)}>Cash payment</button>}{['PENDING', 'CONFIRMED'].includes(booking.status) && <button className="table-action table-action-danger" onClick={() => void setStatus(booking, 'CANCELLED')}>Cancel</button>}</div></td>}</tr>
        })}
      </tbody></table>{!bookings.length && !error && <EmptyState title="No reservations yet" detail="Customer website booking requests will appear here." />}</div>
    </PageFrame>
  )
}

function HousekeepingPage({ user, refreshKey, onNotify }: { user: StaffUser; refreshKey: number; onNotify: (message: string) => void }) {
  const [tasks, setTasks] = useState<CleaningTask[]>([])
  const [error, setError] = useState('')
  const canUpdate = user.role === 'ADMIN' || user.role === 'HOUSEKEEPING'
  async function load() { try { setTasks(await api<CleaningTask[]>('/housekeeping')) } catch (reason) { setError(reason instanceof ApiError ? reason.message : 'Housekeeping tasks could not be loaded.') } }
  useEffect(() => { void load() }, [refreshKey])
  async function update(task: CleaningTask, status: string) {
    try {
      await api(`/housekeeping/${task.id}`, { method: 'PATCH', body: JSON.stringify({ status, ...(user.role === 'HOUSEKEEPING' && !task.assignedTo ? { assignedToId: user.id } : {}) }) })
      onNotify(`Room ${task.room.number} task updated.`)
      await load()
    } catch (reason) { onNotify(reason instanceof ApiError ? reason.message : 'Task could not be updated.') }
  }
  return (
    <PageFrame eyebrow="ROOM TURNOVER AND GUEST REQUESTS" title="Housekeeping">
      {user.role === 'HOUSEKEEPING' && <MaintenanceReport onNotify={onNotify} onReported={() => void load()} />}
      <div className="task-list">
        {error && <ErrorPanel message={error} />}
        {tasks.map((task) => (
          <article className="task-card" key={task.id}>
            <div className={`task-symbol ${task.status.toLowerCase()}`}><Sparkles size={19} /></div>
            <div className="task-body">
              <div className="task-title"><strong>Room {task.room.number} <span>·</span> {task.room.name}</strong><StatusPill value={task.status} /></div>
              <p>{task.note || 'Room cleaning requested.'}</p>
              <small>{task.booking ? `${task.booking.guestName ? `${task.booking.guestName} · ` : ''}${task.booking.reference}` : 'Room turnover'} · {new Date(task.createdAt).toLocaleString()}</small>
              {task.assignedTo && <small className="assigned-note">Assigned to {task.assignedTo.fullName}</small>}
            </div>
            {canUpdate && task.status !== 'COMPLETED' && (
              <div className="task-action">
                <button className="button button-outline" onClick={() => void update(task, task.status === 'PENDING' ? 'ASSIGNED' : task.status === 'ASSIGNED' ? 'IN_PROGRESS' : 'COMPLETED')}>
                  {task.status === 'PENDING' ? 'Assign to me' : task.status === 'ASSIGNED' ? 'Start cleaning' : 'Mark complete'} <ArrowRight size={14} />
                </button>
              </div>
            )}
          </article>
        ))}
        {!tasks.length && !error && <EmptyState title="All caught up" detail="Turnover cleaning tasks and guest requests will show here." />}
      </div>
    </PageFrame>
  )
}

function MaintenanceReport({ onNotify, onReported }: { onNotify: (message: string) => void; onReported: () => void }) {
  const [rooms, setRooms] = useState<Room[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    void api<Room[]>('/rooms').then(setRooms).catch((reason: unknown) => setError(reason instanceof ApiError ? reason.message : 'Rooms could not be loaded.'))
  }, [])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    try {
      const result = await api<{ message: string }>('/housekeeping/maintenance', {
        method: 'POST',
        body: JSON.stringify({ roomId: form.get('roomId'), note: form.get('note') }),
      })
      onNotify(result.message)
      onReported()
      formElement.reset()
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : 'Maintenance issue could not be reported.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="staff-panel maintenance-report">
      <div className="panel-heading"><div><span className="eyebrow">ROOM ISSUE</span><h2>Report maintenance</h2></div></div>
      {error && <ErrorPanel message={error} />}
      <form className="stack-form" onSubmit={submit}>
        <label>Room<select name="roomId" required defaultValue=""><option value="" disabled>Choose a room</option>{rooms.map((room) => <option value={room.id} key={room.id}>{room.number} · {room.name}</option>)}</select></label>
        <label>Issue details<textarea name="note" minLength={5} maxLength={500} required rows={2} placeholder="Describe the issue for the maintenance team" /></label>
        <button className="button button-outline" disabled={busy}>{busy ? 'Sending…' : 'Report issue'} <ArrowRight size={14} /></button>
      </form>
    </section>
  )
}

function FinancePage({ role, refreshKey, onNotify }: { role: AccountRole; refreshKey: number; onNotify: (message: string) => void }) {
  const [data, setData] = useState<{ income: number; expenses: number; operatingSurplus: number; transactions: FinanceTransaction[] } | null>(null)
  const [payments, setPayments] = useState<FinancePayment[]>([])
  const [paymentBookings, setPaymentBookings] = useState<PaymentBooking[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function load() {
    try {
      const summaryPromise = api<{ income: number; expenses: number; operatingSurplus: number; transactions: FinanceTransaction[] }>('/finance/summary')
      const paymentPromise = role === 'HOTEL_MANAGER'
        ? Promise.resolve({ payments: [] as FinancePayment[], bookings: [] as PaymentBooking[] })
        : Promise.all([
            api<FinancePayment[]>('/finance/payments'),
            api<PaymentBooking[]>('/finance/payment-bookings'),
          ]).then(([nextPayments, nextBookings]) => ({ payments: nextPayments, bookings: nextBookings }))
      const [summary, paymentData] = await Promise.all([summaryPromise, paymentPromise])
      setData(summary)
      setPayments(paymentData.payments)
      setPaymentBookings(paymentData.bookings)
      setError('')
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : 'Finance data could not be loaded.')
    }
  }
  useEffect(() => { void load() }, [refreshKey])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    try {
      await api('/finance/transactions', { method: 'POST', body: JSON.stringify({ type: form.get('type'), category: form.get('category'), description: form.get('description'), amount: Number(form.get('amount')), occurredAt: form.get('occurredAt') || undefined }) })
      formElement.reset()
      onNotify('Transaction added to the finance ledger.')
      await load()
    } catch (reason) { onNotify(reason instanceof ApiError ? reason.message : 'Transaction could not be saved.') }
    finally { setBusy(false) }
  }
  async function submitPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    const form = new FormData(event.currentTarget)
    const bookingId = String(form.get('bookingId'))
    try {
      await api(`/bookings/${bookingId}/payments`, {
        method: 'POST',
        body: JSON.stringify({ amount: Number(form.get('paymentAmount')) }),
      })
      onNotify('Payment recorded.')
      await load()
    } catch (reason) {
      onNotify(reason instanceof ApiError ? reason.message : 'Payment could not be recorded.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <PageFrame eyebrow="REAL RECORDED TRANSACTIONS" title="Finance">
      {error && <ErrorPanel message={error} />}
      {data && <>
        <div className="finance-cards"><SummaryCard icon={<ArrowUpRight />} label="Total income" value={formatMoney(data.income)} /><SummaryCard icon={<ArrowDownRight />} label="Total expenses" value={formatMoney(data.expenses)} /><SummaryCard icon={<DollarSign />} label="Operating surplus" value={formatMoney(data.operatingSurplus)} /></div>
        <div className="finance-layout">
          <section className="staff-panel"><div className="panel-heading"><div><span className="eyebrow">LEDGER</span><h2>Transaction history</h2></div><span className="record-count">{data.transactions.length} records</span></div>
            <div className="table-card table-embedded"><table><thead><tr><th>DATE</th><th>DESCRIPTION</th><th>CATEGORY</th><th>RECORDED BY</th><th>AMOUNT</th></tr></thead><tbody>{data.transactions.map((transaction) => <tr key={transaction.id}><td>{dateLabel(transaction.occurredAt)}</td><td><strong>{transaction.description}</strong></td><td>{transaction.category}</td><td>{transaction.recordedBy.fullName}</td><td className={transaction.type === 'INCOME' ? 'amount-positive' : 'amount-negative'}>{transaction.type === 'INCOME' ? '+' : '−'}{formatMoney(transaction.amount)}</td></tr>)}</tbody></table>{!data.transactions.length && <EmptyState title="No transactions recorded" detail="Add real income and expenses to see totals here." />}</div>
          </section>
          {role !== 'HOTEL_MANAGER' && <section className="staff-panel"><div className="panel-heading"><div><span className="eyebrow">ADD TO THE LEDGER</span><h2>Record transaction</h2></div><FileText size={18} /></div>
            <form className="stack-form" onSubmit={submit}><label>Type<select name="type"><option value="INCOME">Income</option><option value="EXPENSE">Expense</option></select></label><label>Category<select name="category"><option>Room bookings</option><option>Laundry services</option><option>Food and drinks</option><option>Airport transfers</option><option>Other services</option><option>Employee salaries</option><option>Electricity</option><option>Water</option><option>Internet</option><option>Cleaning supplies</option><option>Maintenance</option><option>Marketing</option><option>Other expenses</option></select></label><label>Description<input name="description" required minLength={2} /></label><div className="form-row"><label>Amount (USD)<input name="amount" type="number" min="0.01" step="0.01" required /></label><label>Date<input name="occurredAt" type="date" defaultValue={today()} /></label></div><button className="button button-navy button-full" disabled={busy}>{busy ? 'Saving…' : 'Save transaction'} <ArrowRight size={15} /></button></form>
          </section>}
        </div>
        {role !== 'HOTEL_MANAGER' && (
          <div className="finance-layout finance-payments">
            <section className="staff-panel">
              <div className="panel-heading"><div><span className="eyebrow">PAYMENT RECORDS</span><h2>Booking payments</h2></div><span className="record-count">{payments.length} records</span></div>
              <div className="table-card table-embedded"><table><thead><tr><th>DATE</th><th>REFERENCE</th><th>ROOM</th><th>METHOD</th><th>STATUS</th><th>AMOUNT</th></tr></thead><tbody>{payments.map((payment) => <tr key={payment.id}><td>{dateLabel(payment.receivedAt || payment.createdAt)}</td><td><strong>{payment.reference}</strong></td><td>{payment.roomNumber}</td><td>{payment.method}</td><td><StatusPill value={payment.status} /></td><td>{formatMoney(payment.amount)}</td></tr>)}</tbody></table>{!payments.length && <EmptyState title="No payment records" detail="Payments received for reservations will appear here." />}</div>
            </section>
            <section className="staff-panel">
              <div className="panel-heading"><div><span className="eyebrow">COLLECT A PAYMENT</span><h2>Record booking payment</h2></div><Wallet size={18} /></div>
              <form className="stack-form" onSubmit={submitPayment}>
                <label>Reservation<select name="bookingId" required defaultValue=""><option value="" disabled>Choose a reservation</option>{paymentBookings.filter((booking) => Number(booking.balance) > 0).map((booking) => <option value={booking.id} key={booking.id}>{booking.reference} · Room {booking.roomNumber} · Due {formatMoney(booking.balance)}</option>)}</select></label>
                <label>Amount received (USD)<input name="paymentAmount" type="number" min="0.01" step="0.01" required /></label>
                {!paymentBookings.some((booking) => Number(booking.balance) > 0) && <p className="form-hint">There are no unpaid active reservations.</p>}
                <button className="button button-navy button-full" disabled={busy || !paymentBookings.some((booking) => Number(booking.balance) > 0)}>{busy ? 'Saving…' : 'Record payment'} <ArrowRight size={15} /></button>
              </form>
            </section>
          </div>
        )}
        <p className="finance-footnote">Operating surplus = recorded income − recorded expenses. This excludes taxes, financing repayments, depreciation and any other costs not entered in the ledger.</p>
      </>}
    </PageFrame>
  )
}

function SummaryCard({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return <article className="summary-card"><span className="summary-icon">{icon}</span><span>{label}</span><strong>{value}</strong></article>
}

function EmployeesPage({ role, refreshKey, onNotify }: { role: AccountRole; refreshKey: number; onNotify: (message: string) => void }) {
  const [employees, setEmployees] = useState<Employee[]>([])
  const [showForm, setShowForm] = useState(false)
  async function load() { try { setEmployees(await api<Employee[]>('/employees')) } catch (reason) { onNotify(reason instanceof ApiError ? reason.message : 'Employees could not be loaded.') } }
  useEffect(() => { void load() }, [refreshKey])
  async function setActive(employee: Employee) {
    try { await api(`/employees/${employee.id}`, { method: 'PATCH', body: JSON.stringify({ active: !employee.active }) }); onNotify('Employee account updated.'); await load() }
    catch (reason) { onNotify(reason instanceof ApiError ? reason.message : 'Employee could not be updated.') }
  }
  return <PageFrame eyebrow="ACCOUNTS AND ACCESS" title="Team management" action={role === 'ADMIN' ? <button className="button button-navy" onClick={() => setShowForm(true)}><Plus size={16} /> Add employee</button> : undefined}><div className="table-card"><table><thead><tr><th>EMPLOYEE</th><th>EMAIL</th><th>ROLE</th><th>STATUS</th>{role === 'ADMIN' && <th></th>}</tr></thead><tbody>{employees.map((employee) => <tr key={employee.id}><td><strong>{employee.fullName}</strong><small>Added {dateLabel(employee.createdAt)}</small></td><td>{employee.email}</td><td>{employee.role.replace('_', ' ')}</td><td><StatusPill value={employee.active ? 'ACTIVE' : 'INACTIVE'} /></td>{role === 'ADMIN' && <td><button className="table-action" onClick={() => void setActive(employee)}>{employee.active ? 'Deactivate' : 'Activate'}</button></td>}</tr>)}</tbody></table></div>{showForm && <AddEmployeeModal onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); onNotify('Employee account created.'); void load() }} />}</PageFrame>
}

function AddEmployeeModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    try { await api('/employees', { method: 'POST', body: JSON.stringify({ fullName: form.get('fullName'), email: form.get('email'), role: form.get('role'), password: form.get('password') }) }); onSaved() }
    catch (reason) { setError(reason instanceof ApiError ? reason.message : 'Employee could not be added.') }
  }
  return <Modal title="Add a team member" onClose={onClose}>{error && <div className="form-error">{error}</div>}<form className="stack-form" onSubmit={submit}><label>Full name<input name="fullName" minLength={2} required /></label><label>Work email<input name="email" type="email" required /></label><label>Role<select name="role"><option value="HOTEL_MANAGER">Hotel manager</option><option value="RECEPTIONIST">Receptionist</option><option value="HOUSEKEEPING">Housekeeping</option><option value="FINANCE">Finance</option><option value="ADMIN">Administrator</option></select></label><label>Temporary password<input name="password" type="password" minLength={12} required /><small className="form-hint">Use at least 12 characters. Share it securely and change it later.</small></label><button className="button button-navy button-full">Create account <ArrowRight size={15} /></button></form></Modal>
}

function FeedbackPage({ role, refreshKey, onNotify }: { role: AccountRole; refreshKey: number; onNotify: (message: string) => void }) {
  const [reviews, setReviews] = useState<Review[]>([])
  async function load() { try { setReviews(await api<Review[]>('/reviews')) } catch (reason) { onNotify(reason instanceof ApiError ? reason.message : 'Feedback could not be loaded.') } }
  useEffect(() => { void load() }, [refreshKey])
  async function resolve(review: Review) {
    const response = window.prompt('Write a response for this guest:', review.response ?? '')
    if (response === null) return
    try { await api(`/reviews/${review.id}`, { method: 'PATCH', body: JSON.stringify({ response, resolved: true }) }); onNotify('Guest feedback updated.'); await load() }
    catch (reason) { onNotify(reason instanceof ApiError ? reason.message : 'Feedback could not be updated.') }
  }
  return <PageFrame eyebrow="GUEST VOICE" title="Guest feedback"><div className="review-list">{reviews.map((review) => <article className="review-card" key={review.id}><div className="review-card-top"><div><strong>{review.guestName}</strong><small>{review.email} · {dateLabel(review.createdAt)}</small></div><span className="review-rating">{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</span></div><p>{review.message}</p>{review.response && <div className="review-response"><b>Hotel response:</b> {review.response}</div>}{role !== 'HOTEL_MANAGER' && <button className="table-action" onClick={() => void resolve(review)}>{review.resolved ? 'Update response' : 'Respond / resolve'}</button>}</article>)}{!reviews.length && <EmptyState title="No guest feedback yet" detail="Reviews submitted from the hotel website will appear here." />}</div></PageFrame>
}

function PromotionsPage({ refreshKey, onNotify }: { refreshKey: number; onNotify: (message: string) => void }) {
  const [promotions, setPromotions] = useState<{ id: string; code: string; description: string; discountType: string; discountValue: number; startsAt: string; endsAt: string; active: boolean }[]>([])
  const [error, setError] = useState('')
  async function load() { try { setPromotions(await api('/promotions')) } catch (reason) { setError(reason instanceof ApiError ? reason.message : 'Promotions could not be loaded.') } }
  useEffect(() => { void load() }, [refreshKey])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    try {
      await api('/promotions', { method: 'POST', body: JSON.stringify({ code: form.get('code'), description: form.get('description'), discountType: form.get('discountType'), discountValue: Number(form.get('discountValue')), startsAt: new Date(String(form.get('startsAt'))).toISOString(), endsAt: new Date(String(form.get('endsAt'))).toISOString() }) })
      formElement.reset()
      onNotify('Promotion created.')
      await load()
    } catch (reason) { onNotify(reason instanceof ApiError ? reason.message : 'Promotion could not be created.') }
  }
  async function toggle(promotion: (typeof promotions)[number]) {
    try { await api(`/promotions/${promotion.id}`, { method: 'PATCH', body: JSON.stringify({ active: !promotion.active }) }); await load() }
    catch (reason) { onNotify(reason instanceof ApiError ? reason.message : 'Promotion could not be updated.') }
  }
  return <PageFrame eyebrow="OFFERS AND DISCOUNT CODES" title="Promotions">{error && <ErrorPanel message={error} />}<div className="finance-layout"><section className="staff-panel"><div className="panel-heading"><div><span className="eyebrow">CURRENT AND PAST OFFERS</span><h2>Discount codes</h2></div></div><div className="promo-list">{promotions.map((promo) => <article className="promo-row" key={promo.id}><div className="promo-code">{promo.code}</div><div className="promo-description"><strong>{promo.description}</strong><small>{promo.discountType === 'PERCENT' ? `${promo.discountValue}% off` : `${formatMoney(promo.discountValue)} off`} · {dateLabel(promo.startsAt)} – {dateLabel(promo.endsAt)}</small></div><StatusPill value={promo.active ? 'ACTIVE' : 'INACTIVE'} /><button className="table-action" onClick={() => void toggle(promo)}>{promo.active ? 'Deactivate' : 'Activate'}</button></article>)}{!promotions.length && <EmptyState title="No promotions created" detail="Create a code for your next special offer." />}</div></section><section className="staff-panel"><div className="panel-heading"><div><span className="eyebrow">NEW OFFER</span><h2>Create a promotion</h2></div></div><form className="stack-form" onSubmit={submit}><label>Discount code<input name="code" maxLength={24} required /></label><label>Description<input name="description" required /></label><div className="form-row"><label>Discount<select name="discountType"><option value="PERCENT">Percentage</option><option value="FIXED">Fixed amount</option></select></label><label>Value<input name="discountValue" type="number" min="0.01" step="0.01" required /></label></div><label>Starts<input name="startsAt" type="datetime-local" required /></label><label>Ends<input name="endsAt" type="datetime-local" required /></label>  <p className="form-hint">Active codes can be entered on the public booking form.</p><button className="button button-navy button-full">Create promotion <ArrowRight size={15} /></button></form></section></div></PageFrame>
}

function PageFrame({ eyebrow, title, action, children }: { eyebrow: string; title: string; action?: ReactNode; children: ReactNode }) {
  return <section className="staff-page"><div className="staff-page-heading"><div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2></div>{action}</div>{children}</section>
}

function StatusPill({ value }: { value: string }) {
  const state = value.toLowerCase()
  return <span className={`status-pill status-${state}`}>{value.replaceAll('_', ' ').toLowerCase()}</span>
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="empty-state"><span className="empty-icon"><CircleHelp size={20} /></span><h3>{title}</h3><p>{detail}</p></div>
}

function ErrorPanel({ message }: { message: string }) {
  return <div className="notice notice-error"><CircleHelp size={18} /><span>{message}</span></div>
}

function PageLoading() {
  return <div className="loading-state"><span className="spinner" /> Loading hotel records…</div>
}

export default App
