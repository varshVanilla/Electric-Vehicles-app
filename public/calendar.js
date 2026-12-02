const minute = 60_000
const day = 1_440 * minute
const singaporeOffset = 480 * minute
const hourHeight = 54
const minBlockMinutes = 32

const monthName = new Intl.DateTimeFormat('en-SG', { timeZone: 'UTC', month: 'long', year: 'numeric' })
const fullDate = new Intl.DateTimeFormat('en-SG', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const shortDate = new Intl.DateTimeFormat('en-SG', { timeZone: 'UTC', day: 'numeric', month: 'short' })
const weekday = new Intl.DateTimeFormat('en-SG', { timeZone: 'UTC', weekday: 'short' })
const time = new Intl.DateTimeFormat('en-SG', { timeZone: 'Asia/Singapore', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

export function appointmentWindow(appointment) {
  const scheduled = Date.parse(appointment.scheduledAt)
  const started = Date.parse(appointment.startedAt)
  const finished = Date.parse(appointment.completedAt)
  const bookedMinutes = Number(appointment.scheduledMinutes)
  const duration = bookedMinutes > 0 && bookedMinutes <= 1440 ? bookedMinutes : 60

  if (appointment.status === 'completed' && Number.isFinite(finished)) {
    if (started < finished) return { start: started, end: finished, type: 'actual' }
    return { start: finished, end: finished, type: 'finished' }
  }
  if (appointment.status === 'in_progress' && Number.isFinite(started)) {
    return { start: started, end: started + duration * minute, type: 'estimated' }
  }
  return { start: scheduled, end: scheduled + duration * minute, type: 'booked' }
}

function singaporeDay(timestamp) {
  return Math.floor((timestamp + singaporeOffset) / day) * day
}

function startOfWeek(date) {
  return date - new Date(date).getUTCDay() * day
}

function boundsForDay(entries, date) {
  const from = date - singaporeOffset
  const to = from + day
  return entries
    .filter(entry => entry.start < to && (entry.end > from || entry.start === from))
    .map(entry => ({ ...entry, from: Math.max(entry.start, from), to: Math.min(entry.end, to) }))
}

function make(tag, className, content) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (content !== undefined) node.textContent = content
  return node
}

function button(className, text, onClick) {
  const element = make('button', className, text)
  element.type = 'button'
  element.addEventListener('click', onClick)
  return element
}

function hasFinishMarker(entry) {
  return entry.type === 'finished' || (entry.type === 'actual' && entry.end - entry.start < minute)
}

function timeDescription(entry) {
  if (hasFinishMarker(entry)) {
    const duration = entry.type === 'actual' ? ' (under 1 min)' : ''
    return 'Finished ' + time.format(entry.end) + duration
  }
  const range = time.format(entry.start) + '–' + time.format(entry.end)
  if (entry.type === 'estimated') return range + ' (estimated end)'
  if (entry.type === 'actual') return range + ' (actual)'
  return range + ' (booked)'
}

function placeBlocks(entries, date) {
  const midnight = date - singaporeOffset
  let lanes = []
  let groups = []
  let groupEnd = 0
  for (const entry of entries) {
    const start = (entry.from - midnight) / minute
    const end = (entry.to - midnight) / minute
    const top = Math.min(start, 1440 - minBlockMinutes)
    const bottom = Math.max(end, top + minBlockMinutes)
    if (!lanes.length || top >= groupEnd) {
      lanes = []
      groups.push({ lanes, events: [] })
      groupEnd = bottom
    }
    let lane = lanes.findIndex(usedUntil => usedUntil <= top)
    if (lane < 0) lane = lanes.length
    lanes[lane] = bottom
    groupEnd = Math.max(groupEnd, bottom)
    groups.at(-1).events.push({ entry, top, bottom, lane })
  }
  return groups
}

export function mountCalendar(openAppointment, labels) {
  const container = document.querySelector('#calendar-panel')
  const title = container.querySelector('#calendar-period')
  const grid = container.querySelector('#calendar-grid')
  const message = container.querySelector('#calendar-message')
  const viewButtons = [...container.querySelectorAll('[data-calendar-view]')]
  let mode = matchMedia('(max-width: 600px)').matches ? 'day' : 'week'
  let anchor = singaporeDay(Date.now())
  let entries = []
  let statusMessage = ''

  function selectDay(date) {
    anchor = date
    mode = 'day'
    paint()
    title.focus()
  }

  function dayButton(date, label, className) {
    const control = button(className, label, () => selectDay(date))
    control.setAttribute('aria-label', 'Open ' + fullDate.format(date))
    if (date === singaporeDay(Date.now())) control.setAttribute('aria-current', 'date')
    return control
  }

  function eventButton(entry, compact = false, narrow = false) {
    const { appointment } = entry
    const label = timeDescription(entry)
    const event = button('calendar-event', '', click => openAppointment(appointment, click.currentTarget))
    event.dataset.tone = appointment.status
    event.dataset.calendarAppointment = appointment.id
    const name = appointment.service + ' · ' + appointment.customer
    event.setAttribute('aria-label', label + ' SGT, ' + name + ', ' + labels[appointment.status] + ', appointment ' + appointment.id)
    event.title = label + ' SGT · ' + name + ' · ' + labels[appointment.status]
    let visibleTime = label
    if (compact || narrow) {
      visibleTime = time.format(hasFinishMarker(entry) ? entry.end : entry.from)
    } else if (mode === 'week') {
      visibleTime = hasFinishMarker(entry)
        ? 'Finished ' + time.format(entry.end)
        : time.format(entry.from) + '–' + time.format(entry.to)
    }
    if (compact) event.classList.add('calendar-event-compact')
    event.append(make('time', '', visibleTime), make('span', 'calendar-event-name', name))
    return event
  }

  function monthView() {
    const active = new Date(anchor)
    const monthStart = Date.UTC(active.getUTCFullYear(), active.getUTCMonth(), 1)
    const monthEnd = Date.UTC(active.getUTCFullYear(), active.getUTCMonth() + 1, 1)
    const visibleStart = startOfWeek(monthStart)
    const visibleEnd = startOfWeek(monthEnd - day) + 7 * day
    title.textContent = monthName.format(anchor)
    const view = make('div', 'calendar-month')
    for (let offset = 0; offset < 7; offset += 1) {
      view.append(make('div', 'calendar-weekday', weekday.format(visibleStart + offset * day)))
    }
    for (let date = visibleStart; date < visibleEnd; date += day) {
      const cell = make('div', 'calendar-month-cell')
      if (date < monthStart || date >= monthEnd) cell.classList.add('calendar-outside-month')
      const label = String(new Date(date).getUTCDate())
      cell.append(dayButton(date, label, 'calendar-date-number'))
      for (const entry of boundsForDay(entries, date)) cell.append(eventButton(entry, true))
      view.append(cell)
    }
    return view
  }

  function timeline() {
    const first = mode === 'week' ? startOfWeek(anchor) : anchor
    const days = Array.from({ length: mode === 'week' ? 7 : 1 }, (_, index) => first + index * day)
    title.textContent = mode === 'week'
      ? shortDate.format(first) + ' – ' + shortDate.format(days.at(-1)) + ' ' + new Date(days.at(-1)).getUTCFullYear()
      : fullDate.format(anchor)
    const blocks = days.map(date => placeBlocks(boundsForDay(entries, date), date))
    const positions = blocks.flatMap(groups => groups.flatMap(group => group.events))
    const earliest = positions.reduce((start, entry) => Math.min(start, Math.floor(entry.top / 60)), 8)
    const latest = positions.reduce((end, entry) => Math.max(end, Math.ceil(entry.bottom / 60)), 18)
    const height = (latest - earliest) * hourHeight
    const view = make('div', 'calendar-timeline')
    view.classList.toggle('calendar-week', mode === 'week')
    view.style.setProperty('--day-count', days.length)
    view.style.setProperty('--timeline-height', height + 'px')
    view.style.setProperty('--hour-height', hourHeight + 'px')
    view.append(make('div', 'calendar-zone', 'SGT'))

    for (const date of days) {
      const header = make('div', 'calendar-day-heading')
      if (mode === 'week') header.append(dayButton(date, weekday.format(date) + ' ' + new Date(date).getUTCDate(), 'calendar-day-link'))
      else header.textContent = shortDate.format(date)
      view.append(header)
    }

    const axis = make('div', 'calendar-hours')
    for (let hour = earliest; hour < latest; hour += 1) {
      axis.append(make('span', 'calendar-hour', String(hour).padStart(2, '0') + ':00'))
    }
    view.append(axis)

    for (const groups of blocks) {
      const column = make('div', 'calendar-time-column')
      for (const { lanes, events } of groups) {
        for (const { entry, top, bottom, lane } of events) {
          const event = eventButton(entry, false, mode === 'week' && lanes.length > 1)
          event.style.setProperty('--top', (top / 60 - earliest) * hourHeight + 'px')
          event.style.setProperty('--height', ((bottom - top) / 60 * hourHeight) + 'px')
          event.style.setProperty('--left', lane * 100 / lanes.length + '%')
          event.style.setProperty('--width', 100 / lanes.length + '%')
          event.classList.toggle('calendar-event-short', bottom - top < 49)
          column.append(event)
        }
      }
      view.append(column)
    }
    return view
  }

  function paint() {
    for (const control of viewButtons) control.setAttribute('aria-pressed', String(control.dataset.calendarView === mode))
    const view = mode === 'month' ? monthView() : timeline()
    grid.replaceChildren(view)
    const visible = view.querySelector('.calendar-event')
    message.textContent = statusMessage || (visible ? '' : 'No appointments in this view.')
    message.hidden = !message.textContent
  }

  function shift(amount) {
    if (mode === 'month') {
      const current = new Date(anchor)
      anchor = Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + amount, 1)
    } else {
      anchor += amount * (mode === 'week' ? 7 : 1) * day
    }
    paint()
  }

  container.querySelector('#calendar-previous').addEventListener('click', () => shift(-1))
  container.querySelector('#calendar-next').addEventListener('click', () => shift(1))
  container.querySelector('#calendar-today').addEventListener('click', () => {
    anchor = singaporeDay(Date.now())
    paint()
  })
  for (const control of viewButtons) {
    control.addEventListener('click', () => {
      mode = control.dataset.calendarView
      paint()
    })
  }

  return {
    reveal(appointment) {
      const { start } = appointmentWindow(appointment)
      if (!Number.isFinite(start)) return
      anchor = singaporeDay(start)
      paint()
    },

    render(appointments, state) {
      entries = appointments
        .map(appointment => ({ appointment, ...appointmentWindow(appointment) }))
        .filter(entry => Number.isFinite(entry.start))
        .sort((left, right) => left.start - right.start || left.end - right.end)
      statusMessage = state.error || (state.loading && !entries.length ? 'Loading appointments…' : '')
      paint()
    }
  }
}
