import { useEffect, useMemo, useState } from 'react'

const WEEKDAYS = ['Sön', 'Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör']

function nextDays(count) {
  const days = []
  const base = new Date()
  base.setHours(0, 0, 0, 0)
  for (let i = 0; i < count; i++) {
    const d = new Date(base)
    d.setDate(base.getDate() + i)
    const iso = d.toISOString().slice(0, 10)
    days.push({ iso, dow: WEEKDAYS[d.getDay()], num: d.getDate(), closed: d.getDay() === 0 || d.getDay() === 1 })
  }
  return days
}

function BookingFlow() {
  const [services, setServices] = useState([])
  const [staff, setStaff] = useState([])
  const [step, setStep] = useState(1)

  const [serviceId, setServiceId] = useState(null)
  const [staffId, setStaffId] = useState(null)
  const [date, setDate] = useState(null)
  const [slots, setSlots] = useState([])
  const [time, setTime] = useState(null)
  const [loadingSlots, setLoadingSlots] = useState(false)

  const [form, setForm] = useState({ name: '', email: '', phone: '' })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const [confirmed, setConfirmed] = useState(null)

  const days = useMemo(() => nextDays(14), [])

  useEffect(() => {
    fetch('/api/services').then((r) => r.json()).then(setServices)
  }, [])

  useEffect(() => {
    if (!serviceId) { setStaff([]); return }
    fetch(`/api/staff?serviceId=${serviceId}`).then((r) => r.json()).then((list) => {
      setStaff(list)
      setStaffId(null)
    })
  }, [serviceId])

  useEffect(() => {
    if (!serviceId || !staffId || !date) { setSlots([]); return }
    setLoadingSlots(true)
    setTime(null)
    fetch(`/api/availability?staffId=${staffId}&serviceId=${serviceId}&date=${date}`)
      .then((r) => r.json())
      .then((data) => setSlots(data.slots || []))
      .finally(() => setLoadingSlots(false))
  }, [serviceId, staffId, date])

  const selectedService = services.find((s) => s.id === serviceId)
  const selectedStaff = staff.find((s) => s.id === staffId)

  function goTo(n) { setStep(n); setError(null) }

  async function submitBooking(e) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serviceId, staffId, date, startTime: time,
          customerName: form.name, customerEmail: form.email, customerPhone: form.phone,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Något gick fel')
      setConfirmed(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  function resetAll() {
    setStep(1); setServiceId(null); setStaffId(null); setDate(null)
    setSlots([]); setTime(null); setForm({ name: '', email: '', phone: '' })
    setConfirmed(null); setError(null)
  }

  if (confirmed) {
    return (
      <div className="card confirm-screen">
        <h2>Din tid är bokad ✓</h2>
        <p style={{ color: 'var(--ink-soft)', marginTop: 10 }}>
          Vi har skickat en bekräftelse till {confirmed.customer_email}.
        </p>
        <div className="summary" style={{ textAlign: 'left', marginTop: 20 }}>
          <div className="row"><span>Tjänst</span><b>{selectedService?.name}</b></div>
          <div className="row"><span>Personal</span><b>{selectedStaff?.name}</b></div>
          <div className="row"><span>Datum</span><b>{confirmed.date}</b></div>
          <div className="row"><span>Tid</span><b>{confirmed.start_time}–{confirmed.end_time}</b></div>
        </div>
        <div className="code mono">Bokningsref: {confirmed.id.slice(0, 8)}</div>
        <div style={{ marginTop: 24 }}>
          <button className="btn btn-primary" onClick={resetAll}>Boka en till tid</button>
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="stepper">
        {[1, 2, 3, 4].map((n) => <div key={n} className={`step ${step >= n ? 'done' : ''}`} />)}
      </div>

      {step === 1 && (
        <div className="card">
          <h3 className="section-title">Välj tjänst</h3>
          <p className="section-hint">Vad vill du boka tid för?</p>
          <div className="choice-grid">
            {services.map((s) => (
              <button
                key={s.id}
                className={`choice-card ${serviceId === s.id ? 'selected' : ''}`}
                onClick={() => setServiceId(s.id)}
              >
                <span className="title">{s.name}</span>
                <span className="meta">{s.description}</span>
                <span className="price">{s.duration_min} min · {s.price_sek} kr</span>
              </button>
            ))}
          </div>
          <div className="actions">
            <span />
            <button className="btn btn-primary" disabled={!serviceId} onClick={() => goTo(2)}>Nästa</button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="card">
          <h3 className="section-title">Välj personal</h3>
          <p className="section-hint">Vem vill du boka {selectedService?.name.toLowerCase()} hos?</p>
          <div className="choice-grid">
            {staff.map((p) => (
              <button
                key={p.id}
                className={`choice-card ${staffId === p.id ? 'selected' : ''}`}
                onClick={() => setStaffId(p.id)}
              >
                <span className="title">{p.name}</span>
                <span className="meta">{p.role}</span>
              </button>
            ))}
          </div>
          <div className="actions">
            <button className="btn btn-text" onClick={() => goTo(1)}>Tillbaka</button>
            <button className="btn btn-primary" disabled={!staffId} onClick={() => goTo(3)}>Nästa</button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="card">
          <h3 className="section-title">Välj datum &amp; tid</h3>
          <p className="section-hint">Salongen har öppet tis–lör 09:00–18:00.</p>
          <div className="date-strip">
            {days.map((d) => (
              <button
                key={d.iso}
                className={`date-pill ${date === d.iso ? 'selected' : ''}`}
                disabled={d.closed}
                onClick={() => setDate(d.iso)}
              >
                <div className="dow">{d.dow}</div>
                <div className="num">{d.num}</div>
              </button>
            ))}
          </div>

          {date && (
            loadingSlots ? (
              <p className="empty-note">Laddar lediga tider…</p>
            ) : slots.length === 0 ? (
              <p className="empty-note">Inga lediga tider den här dagen — testa ett annat datum.</p>
            ) : (
              <div className="slot-grid">
                {slots.map((t) => (
                  <button
                    key={t}
                    className={`slot-btn ${time === t ? 'selected' : ''}`}
                    onClick={() => setTime(t)}
                  >
                    {t}
                  </button>
                ))}
              </div>
            )
          )}

          <div className="actions">
            <button className="btn btn-text" onClick={() => goTo(2)}>Tillbaka</button>
            <button className="btn btn-primary" disabled={!time} onClick={() => goTo(4)}>Nästa</button>
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="card">
          <h3 className="section-title">Dina uppgifter</h3>
          <p className="section-hint">Sista steget — vi behöver kunna nå dig om något ändras.</p>

          <div className="summary">
            <div className="row"><span>Tjänst</span><b>{selectedService?.name} ({selectedService?.duration_min} min)</b></div>
            <div className="row"><span>Personal</span><b>{selectedStaff?.name}</b></div>
            <div className="row"><span>Datum</span><b>{date}</b></div>
            <div className="row"><span>Tid</span><b>{time}</b></div>
            <div className="row"><span>Pris</span><b>{selectedService?.price_sek} kr</b></div>
          </div>

          <form className="form-grid" onSubmit={submitBooking}>
            <div className="field">
              <label htmlFor="name">Namn</label>
              <input id="name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="email">E-post</label>
              <input id="email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="phone">Telefon (valfritt)</label>
              <input id="phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>

            {error && <p style={{ color: 'var(--danger)', fontSize: '.88rem' }}>{error}</p>}

            <div className="actions">
              <button type="button" className="btn btn-text" onClick={() => goTo(3)}>Tillbaka</button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Bokar…' : 'Bekräfta bokning'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

function AdminView() {
  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)

  function load() {
    setLoading(true)
    fetch('/api/bookings').then((r) => r.json()).then((data) => { setBookings(data); setLoading(false) })
  }

  useEffect(() => { load() }, [])

  async function cancelBooking(id) {
    await fetch(`/api/bookings/${id}/cancel`, { method: 'PATCH' })
    load()
  }

  return (
    <div className="card">
      <h3 className="section-title">Alla bokningar</h3>
      <p className="section-hint">Enkel översikt utan inloggning — endast för demo.</p>
      {loading ? (
        <p className="empty-note">Laddar…</p>
      ) : bookings.length === 0 ? (
        <p className="empty-note">Inga bokningar än.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Datum</th><th>Tid</th><th>Tjänst</th><th>Personal</th><th>Kund</th><th>Status</th><th></th>
            </tr>
          </thead>
          <tbody>
            {bookings.map((b) => (
              <tr key={b.id}>
                <td>{b.date}</td>
                <td className="mono">{b.start_time}–{b.end_time}</td>
                <td>{b.service_name}</td>
                <td>{b.staff_name}</td>
                <td>{b.customer_name}<br /><span style={{ color: 'var(--ink-soft)', fontSize: '.78rem' }}>{b.customer_email}</span></td>
                <td><span className={`status-badge ${b.status}`}>{b.status === 'confirmed' ? 'Bekräftad' : 'Avbokad'}</span></td>
                <td>
                  <button className="cancel-link" disabled={b.status === 'cancelled'} onClick={() => cancelBooking(b.id)}>
                    Avboka
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

export default function App() {
  const [view, setView] = useState('book')

  return (
    <div className="shell">
      <div className="topbar">
        <div className="brand">
          <span className="name">Studio Lund</span>
          <span className="sub">Hår &amp; skönhet — boka tid online</span>
        </div>
        <div className="nav-tabs">
          <button className={view === 'book' ? 'active' : ''} onClick={() => setView('book')}>Boka tid</button>
          <button className={view === 'admin' ? 'active' : ''} onClick={() => setView('admin')}>Admin</button>
        </div>
      </div>

      {view === 'book' ? <BookingFlow /> : <AdminView />}
    </div>
  )
}
