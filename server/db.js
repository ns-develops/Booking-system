const Database = require('better-sqlite3')
const path = require('path')
const { randomUUID } = require('crypto')

const db = new Database(path.join(__dirname, 'data.db'))
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

db.exec(`
  CREATE TABLE IF NOT EXISTS services (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    duration_min INTEGER NOT NULL,
    price_sek INTEGER NOT NULL,
    description TEXT
  );

  CREATE TABLE IF NOT EXISTS staff (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT
  );

  CREATE TABLE IF NOT EXISTS staff_services (
    staff_id TEXT NOT NULL,
    service_id TEXT NOT NULL,
    PRIMARY KEY (staff_id, service_id),
    FOREIGN KEY (staff_id) REFERENCES staff(id),
    FOREIGN KEY (service_id) REFERENCES services(id)
  );

  CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    service_id TEXT NOT NULL,
    staff_id TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    customer_phone TEXT,
    date TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'confirmed',
    created_at TEXT NOT NULL
  );
`)

const serviceCount = db.prepare('SELECT COUNT(*) AS n FROM services').get().n

if (serviceCount === 0) {
  const insertService = db.prepare(
    'INSERT INTO services (id, name, duration_min, price_sek, description) VALUES (?, ?, ?, ?, ?)'
  )
  const insertStaff = db.prepare('INSERT INTO staff (id, name, role) VALUES (?, ?, ?)')
  const insertLink = db.prepare('INSERT INTO staff_services (staff_id, service_id) VALUES (?, ?)')

  const services = [
    { id: 's1', name: 'Klippning dam', duration: 45, price: 450, desc: 'Klippning, tvätt och styling ingår.' },
    { id: 's2', name: 'Klippning herr', duration: 30, price: 350, desc: 'Klippning och styling.' },
    { id: 's3', name: 'Färgning', duration: 90, price: 950, desc: 'Helfärgning eller slingor, inkl. klippning.' },
    { id: 's4', name: 'Styling', duration: 45, price: 400, desc: 'Fest- eller vardagsstyling.' },
    { id: 's5', name: 'Skäggtrimning', duration: 20, price: 200, desc: 'Formklippning och trimning av skägg.' },
  ]
  services.forEach((s) => insertService.run(s.id, s.name, s.duration, s.price, s.desc))

  const staff = [
    { id: 'st1', name: 'Elin Berg', role: 'Hårstylist', services: ['s1', 's2', 's3', 's4'] },
    { id: 'st2', name: 'Marcus Åhman', role: 'Barberare', services: ['s2', 's5'] },
    { id: 'st3', name: 'Sara Nilsson', role: 'Colorist', services: ['s1', 's3', 's4'] },
  ]
  staff.forEach((p) => {
    insertStaff.run(p.id, p.name, p.role)
    p.services.forEach((sid) => insertLink.run(p.id, sid))
  })

  console.log('Seedade databasen med tjänster och personal.')
}

function toMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

function toHHMM(mins) {
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

const OPEN_MIN = 9 * 60
const CLOSE_MIN = 18 * 60
const STEP_MIN = 15
const CLOSED_WEEKDAYS = [0, 1] // söndag, måndag

function isOpenDay(dateStr) {
  const day = new Date(`${dateStr}T00:00:00`).getDay()
  return !CLOSED_WEEKDAYS.includes(day)
}

function getAvailableSlots(staffId, serviceId, dateStr) {
  const service = db.prepare('SELECT * FROM services WHERE id = ?').get(serviceId)
  if (!service) return { error: 'Okänd tjänst' }
  if (!isOpenDay(dateStr)) return { slots: [] }

  const duration = service.duration_min
  const bookings = db
    .prepare(
      "SELECT start_time, end_time FROM bookings WHERE staff_id = ? AND date = ? AND status = 'confirmed'"
    )
    .all(staffId, dateStr)
  const busy = bookings.map((b) => [toMinutes(b.start_time), toMinutes(b.end_time)])

  const now = new Date()
  const todayStr = now.toISOString().slice(0, 10)
  const isToday = dateStr === todayStr
  const nowMin = now.getHours() * 60 + now.getMinutes()

  const slots = []
  for (let t = OPEN_MIN; t + duration <= CLOSE_MIN; t += STEP_MIN) {
    if (isToday && t <= nowMin) continue
    const overlaps = busy.some(([bs, be]) => t < be && t + duration > bs)
    if (!overlaps) slots.push(toHHMM(t))
  }
  return { slots, durationMin: duration }
}

module.exports = { db, randomUUID, toMinutes, toHHMM, isOpenDay, getAvailableSlots, OPEN_MIN, CLOSE_MIN }
