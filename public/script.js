const iconPaths = {
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  'check-circle': '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  filter: '<path d="M4 6h16M7 12h10m-7 6h4"/>',
  garage: '<path d="M3 21V8l9-5 9 5v13M7 21V11h10v10M7 15h10m-10 3h10"/>',
  history: '<path d="M3 12a9 9 0 1 1 2.6 6.4M3 5v7h7m2-4v5l3 2"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  refresh: '<path d="M20 4v5h-5M4 20v-5h5m10.3-6a8 8 0 0 0-13-3M4.7 15a8 8 0 0 0 13 3"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  tool: '<path d="M14 6a5 5 0 0 0-6 6l-4.7 4.7a2.1 2.1 0 1 0 3 3L11 15a5 5 0 0 0 6-6l-3 3-3-3z"/>'
}

const statuses = ['pending', 'approved', 'rescheduled', 'completed', 'cancelled']
const page = document.body.dataset.page
const rowsElement = document.querySelector('[data-rows]')
const emptyElement = document.querySelector('[data-empty]')
const countElement = document.querySelector('[data-count]')
const errorElement = document.querySelector('[data-error]')
const connectionElement = document.querySelector('[data-connection]')
const searchElement = document.querySelector('[data-search]')
const statusFilter = document.querySelector('[data-status-filter]')
const refreshButton = document.querySelector('[data-refresh]')
const updatedElement = document.querySelector('[data-updated]')
let records = []
let loading = false
let loadSequence = 0

for (const placeholder of document.querySelectorAll('[data-icon]')) {
  const path = iconPaths[placeholder.dataset.icon]
  if (!path) continue
  placeholder.setAttribute('aria-hidden', 'true')
  placeholder.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg>'
}

function make(tag, className, text) {
  const element = document.createElement(tag)
  if (className) element.className = className
  if (text !== undefined) element.textContent = text
  return element
}

function displayDate(value) {
  if (!value) return '—'
  const raw = String(value)
  const dateOnly = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  const date = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(raw)
  if (Number.isNaN(date.getTime())) return raw
  const options = { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Singapore' }
  const formattedDate = new Intl.DateTimeFormat('en-SG', options).format(date)
  if (raw.includes('T')) {
    return formattedDate + ', ' + new Intl.DateTimeFormat('en-SG', {
      hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Singapore'
    }).format(date)
  }
  return formattedDate
}

function formatValue(value) {
  if (value === null || value === undefined || value === '') return '—'
  return String(value)
}

function badge(status) {
  const label = String(status || 'Unknown')
  const element = make('span', 'badge', label.charAt(0).toUpperCase() + label.slice(1).replaceAll('_', ' '))
  if (statuses.includes(label)) element.dataset.tone = label
  return element
}

function cell(row, value, secondary) {
  const element = document.createElement('td')
  if (secondary) {
    element.append(make('span', 'cell-primary', formatValue(value)), make('span', 'cell-secondary', formatValue(secondary)))
  } else {
    element.textContent = formatValue(value)
  }
  row.append(element)
  return element
}

function appointmentRow(appointment) {
  const row = document.createElement('tr')
  cell(row, '#' + appointment.id)
  cell(row, appointment.customer)
  cell(row, appointment.vehicle, appointment.plate)
  cell(row, appointment.service)
  cell(row, displayDate(appointment.scheduledAt))

  const statusCell = document.createElement('td')
  statusCell.append(badge(appointment.status))
  row.append(statusCell)

  const actionCell = document.createElement('td')
  const controls = make('div', 'appointment-controls')
  const select = document.createElement('select')
  select.className = 'status-select'
  select.setAttribute('aria-label', 'New status for appointment ' + appointment.id)
  for (const status of statuses) {
    const option = document.createElement('option')
    option.value = status
    option.textContent = status.charAt(0).toUpperCase() + status.slice(1)
    option.selected = status === appointment.status
    select.append(option)
  }
  const save = make('button', 'button button-small', 'Save')
  save.type = 'button'
  save.disabled = true
  select.addEventListener('change', () => { save.disabled = select.value === appointment.status })
  save.addEventListener('click', () => updateAppointment(appointment, select, save))
  controls.append(select, save)
  actionCell.append(controls)
  row.append(actionCell)
  return row
}

function recordRow(item) {
  const row = document.createElement('tr')
  if (page === 'customers') {
    cell(row, '#' + item.id)
    cell(row, item.name)
    cell(row, item.email)
    cell(row, item.phone)
  } else if (page === 'vehicles') {
    cell(row, item.registration)
    cell(row, item.owner)
    cell(row, [item.make, item.model].filter(Boolean).join(' '))
    cell(row, item.year)
    cell(row, item.mileage === null ? null : Number(item.mileage).toLocaleString('en-SG') + ' km')
    cell(row, item.fuelType)
  } else if (page === 'services') {
    cell(row, '#' + item.id)
    cell(row, item.customer)
    cell(row, item.vehicle, item.registration)
    cell(row, item.service)
    cell(row, displayDate(item.actualDate))
    cell(row, item.technician)
    const cost = item.cost === null || item.cost === undefined
      ? '—'
      : new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(Number(item.cost))
    cell(row, cost)
  } else if (page === 'maintenance') {
    cell(row, '#' + item.id)
    cell(row, item.owner)
    cell(row, item.vehicle, item.registration)
    cell(row, item.reminder, item.message)
    cell(row, displayDate(item.dueDate))
    cell(row, item.dueMileage === null ? null : Number(item.dueMileage).toLocaleString('en-SG') + ' km')
    const status = document.createElement('td')
    status.append(badge(item.status))
    row.append(status)
  }
  return row
}

function render() {
  const query = searchElement.value.trim().toLocaleLowerCase('en-SG')
  const filter = statusFilter ? statusFilter.value.toLocaleLowerCase('en-SG') : ''
  const filtered = records.filter(record => {
    const text = Object.values(record).join(' ').toLocaleLowerCase('en-SG')
    return text.includes(query) && (!filter || String(record.status).toLowerCase() === filter)
  })

  rowsElement.replaceChildren(...filtered.map(page === 'appointments' ? appointmentRow : recordRow))
  emptyElement.hidden = filtered.length > 0
  emptyElement.textContent = loading
    ? 'Loading records…'
    : errorElement.textContent
      ? 'Records could not be loaded.'
      : query || filter
        ? 'No records match your search or filter.'
        : 'No records are available.'
  countElement.textContent = loading && !records.length
    ? 'Loading records…'
    : 'Showing ' + filtered.length + ' of ' + records.length + (records.length === 1 ? ' record' : ' records')
}

async function request(url, options) {
  const response = await fetch(url, options)
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || 'The request could not be completed.')
  return data
}

async function loadRecords() {
  const sequence = ++loadSequence
  loading = true
  errorElement.hidden = true
  if (refreshButton) refreshButton.disabled = true
  if (connectionElement) connectionElement.textContent = 'Connecting to SQL database…'
  render()
  try {
    const data = await request('/api/staff/dashboard')
    if (sequence !== loadSequence) return
    records = data[page] || []
    if (connectionElement) connectionElement.textContent = 'Connected to SQL database'
    if (updatedElement) updatedElement.textContent = 'Updated ' + new Intl.DateTimeFormat('en-SG', {
      hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Singapore'
    }).format(new Date())
  } catch (error) {
    if (sequence !== loadSequence) return
    errorElement.textContent = error.message
    errorElement.hidden = false
    if (connectionElement) connectionElement.textContent = 'Database connection failed'
  } finally {
    if (sequence === loadSequence) {
      loading = false
      if (refreshButton) refreshButton.disabled = false
      render()
    }
  }
}

async function updateAppointment(appointment, select, button) {
  button.disabled = true
  button.textContent = 'Saving…'
  errorElement.hidden = true
  try {
    await request('/api/appointments/' + encodeURIComponent(appointment.id) + '/status', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: select.value, revision: appointment.revision })
    })
    await loadRecords()
  } catch (error) {
    errorElement.textContent = error.message
    errorElement.hidden = false
    button.textContent = 'Save'
    button.disabled = false
  }
}

searchElement.addEventListener('input', render)
if (statusFilter) statusFilter.addEventListener('change', render)
if (refreshButton) refreshButton.addEventListener('click', loadRecords)

loadRecords()
