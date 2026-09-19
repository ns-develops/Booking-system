const express = require('express')
const cors = require('cors')
const { db, randomUUID, getAvailableSlots, toMinutes, toHHMM, isOpenDay } = require('./db')

const app = express()
const PORT = process.env.PORT || 4000

app.use(cors())
app.use(express.json())

// --- Tjänster ---
app.get('/api/services', (req, res) => {
  const services = db.prepare('SELECT * FROM services ORDER BY name').all()
  res.json(services)
})

// --- Personal (valfritt filtrerad på tjänst) ---
app.get('/api/staff', (req, res) => {
  const { serviceId } = req.query
  let staff
  if (serviceId) {
    staff = db
      .prepare(
        `SELECT s.* FROM staff s
         JOIN staff_services ss ON ss.staff_id = s.id
         WHERE ss.service_id = ?
         ORDER BY s.name`
      )
      .all(serviceId)
  } else {
    staff = db.prepare('SELECT * FROM staff ORDER BY name').all()
  }
  res.json(staff)
})

// --- Lediga tider ---
app.get('/api/availability', (req, res) => {
  const { staffId, serviceId, date } = req.query
  if (!staffId || !serviceId || !date) {
    return res.status(400).json({ error: 'staffId, serviceId och date krävs' })
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'date måste vara i formatet YYYY-MM-DD' })
  }
  const result = getAvailableSlots(staffId, serviceId, date)
  if (result.error) return res.status(404).json(result)
  res.json(result)
})

// --- Skapa bokning ---
app.post('/api/bookings', (req, res) => {
  const { serviceId, staffId, date, startTime, customerName, customerEmail, customerPhone } = req.body || {}

  if (!serviceId || !staffId || !date || !startTime || !customerName || !customerEmail) {
    return res.status(400).json({ error: 'Alla obligatoriska fält måste fyllas i' })
  }
  if (!isOpenDay(date)) {
    return res.status(400).json({ error: 'Salongen är stängd det valda datumet' })
  }

  const service = db.prepare('SELECT * FROM services WHERE id = ?').get(serviceId)
  if (!service) return res.status(404).json({ error: 'Okänd tjänst' })

  const startMin = toMinutes(startTime)
  const endMin = startMin + service.duration_min
  const endTime = toHHMM(endMin)

  // Dubbelkolla att tiden fortfarande är ledig (skydd mot krockande bokningar)
  const existing = db
    .prepare(
      "SELECT start_time, end_time FROM bookings WHERE staff_id = ? AND date = ? AND status = 'confirmed'"
    )
    .all(staffId, date)
  const overlaps = existing.some(
    (b) => startMin < toMinutes(b.end_time) && endMin > toMinutes(b.start_time)
  )
  if (overlaps) {
    return res.status(409).json({ error: 'Tiden är tyvärr redan bokad — välj en annan tid' })
  }

  const id = randomUUID()
  db.prepare(
    `INSERT INTO bookings
      (id, service_id, staff_id, customer_name, customer_email, customer_phone, date, start_time, end_time, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?)`
  ).run(id, serviceId, staffId, customerName, customerEmail, customerPhone || null, date, startTime, endTime, new Date().toISOString())

  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id)
  res.status(201).json(booking)
})

// --- Adminlista över bokningar ---
app.get('/api/bookings', (req, res) => {
  const rows = db
    .prepare(
      `SELECT b.*, sv.name AS service_name, st.name AS staff_name
       FROM bookings b
       JOIN services sv ON sv.id = b.service_id
       JOIN staff st ON st.id = b.staff_id
       ORDER BY b.date ASC, b.start_time ASC`
    )
    .all()
  res.json(rows)
})

// --- Avboka ---
app.patch('/api/bookings/:id/cancel', (req, res) => {
  const { id } = req.params
  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id)
  if (!booking) return res.status(404).json({ error: 'Bokningen hittades inte' })
  db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").run(id)
  res.json({ ...booking, status: 'cancelled' })
})

app.get('/api/health', (req, res) => res.json({ ok: true }))

app.listen(PORT, () => {
  console.log(`Studio Lund API igång på http://localhost:${PORT}`)
})
