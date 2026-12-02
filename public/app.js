import { mountCalendar } from './calendar.js'

const statuses = ['pending', 'approved', 'rescheduled', 'completed', 'cancelled']
const statusLabels = Object.fromEntries(statuses.map(status => [
  status,
  status.charAt(0).toUpperCase() + status.slice(1)
]))
const icons = {
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  'calendar-check': '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m5 7 2 2 4-4"/>',
  'check-circle': '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  filter: '<path d="M4 6h16M7 12h10m-7 6h4"/>',
  garage: '<path d="M3 21V8l9-5 9 5v13M7 21V11h10v10M7 15h10m-10 3h10"/>',
  history: '<path d="M3 12a9 9 0 1 1 2.6 6.4M3 5v7h7m2-4v5l3 2"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  refresh: '<path d="M20 4v5h-5M4 20v-5h5m10.3-6a8 8 0 0 0-13-3M4.7 15a8 8 0 0 0 13 3"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  tool: '<path d="M14 6a5 5 0 0 0-6 6l-4.7 4.7a2.1 2.1 0 1 0 3 3L11 15a5 5 0 0 0 6-6l-3 3-3-3z"/>'
}

const element = selector => document.querySelector(selector)
const rows = element('#rows')
const empty = element('#empty')
const search = element('#search')
const statusFilter = element('#status-filter')
const refreshButton = element('#refresh')
const errorLabel = element('#data-label')
const errorDescription = element('#data-description')
const editor = element('#editor')
const editorForm = element('#editor-form')
const editorError = element('#editor-error')
const saveButton = element('#save-status')
const notice = element('#notice')
const calendar = mountCalendar(openEditor, statusLabels)
let appointments = []
let services = []
let editingAppointment = null
let currentView = 'appointments'
let noticeTimer

for (const placeholder of document.querySelectorAll('[data-icon]')) {
  const icon = icons[placeholder.dataset.icon]
  if (icon) {
    placeholder.setAttribute('aria-hidden', 'true')
    placeholder.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + icon + '</svg>'
  }
}

function make(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

async function request(url, options) {
  const response = await fetch(url, options)
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || 'The request could not be completed.')
  return data
}

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return new Intl.DateTimeFormat('en-SG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Singapore'
  }).format(date)
}

function addCell(row, primary, secondary) {
  const cell = document.createElement('td')
  if (secondary) {
    cell.append(make('span', 'cell-primary', primary), make('span', 'cell-secondary', secondary))
  } else {
    cell.textContent = primary || '—'
  }
  row.append(cell)
}

function makeBadge(status) {
  const badge = make('span', 'badge', statusLabels[status] || status || 'Unknown')
  if (statuses.includes(status)) badge.dataset.tone = status
  return badge
}

function makeAppointmentRow(appointment) {
  const row = document.createElement('tr')
  const personCell = document.createElement('td')
  const person = make('div', 'appointment-name')
  const initials = appointment.customer
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0])
    .join('')
    .toUpperCase()
  person.append(make('span', 'customer-avatar', initials), make('span', 'cell-primary', appointment.customer))
  personCell.append(person)
  row.append(personCell)
  addCell(row, appointment.vehicle, appointment.plate)
  addCell(row, formatDate(appointment.scheduledAt))

  const statusCell = document.createElement('td')
  statusCell.append(makeBadge(appointment.status))
  row.append(statusCell)

  const actionCell = document.createElement('td')
  const edit = make('button', 'button button-small', 'Edit status')
  edit.type = 'button'
  edit.addEventListener('click', () => openEditor(appointment))
  actionCell.append(edit)
  row.append(actionCell)
  return row
}

function makeServiceRow(service) {
  const row = document.createElement('tr')
  addCell(row, service.service, service.customer)
  addCell(row, service.vehicle, service.registration)
  addCell(row, formatDate(service.actualDate))
  const statusCell = document.createElement('td')
  statusCell.append(makeBadge('completed'))
  row.append(statusCell, document.createElement('td'))
  return row
}

function renderMetrics() {
  const counts = Object.fromEntries(statuses.map(status => [status, 0]))
  for (const appointment of appointments) {
    if (Object.prototype.hasOwnProperty.call(counts, appointment.status)) counts[appointment.status] += 1
  }
  const total = appointments.length
  element('#status-total').textContent = String(total)
  const stops = []
  let accumulated = 0
  for (const status of statuses) {
    const start = total ? accumulated / total * 100 : 0
    accumulated += counts[status]
    const end = total ? accumulated / total * 100 : 0
    stops.push(`var(--status-${status}) ${start}% ${end}%`)
    element(`[data-count="${status}"]`).textContent = String(counts[status])
    element(`[data-status="${status}"] [data-share]`).textContent = total
      ? `${Math.round(counts[status] / total * 100)}%`
      : '0%'
  }
  element('#status-ring').style.setProperty(
    '--status-gradient',
    total ? `conic-gradient(${stops.join(', ')})` : '#e8ede6'
  )
}

function renderRows() {
  const query = search.value.trim().toLocaleLowerCase('en-SG')
  const selectedStatus = statusFilter.value
  const historyView = currentView === 'history'
  const records = historyView ? services : appointments
  const filtered = records.filter(record => {
    const statusMatches = historyView || selectedStatus === 'all' || record.status === selectedStatus
    const text = Object.values(record).join(' ').toLocaleLowerCase('en-SG')
    return statusMatches && text.includes(query)
  })

  rows.replaceChildren(...filtered.map(historyView ? makeServiceRow : makeAppointmentRow))
  empty.hidden = filtered.length > 0
  empty.textContent = filtered.length
    ? ''
    : query || (selectedStatus !== 'all' && !historyView)
      ? 'No records match your search or filter.'
      : historyView
        ? 'No service records are available.'
        : 'No appointments are available.'
  element('#record-count').textContent =
    `Showing ${filtered.length} of ${records.length} ${historyView ? 'service records' : 'appointments'}`
}

function renderView() {
  currentView = ['calendar', 'history'].includes(location.hash.slice(1))
    ? location.hash.slice(1)
    : 'appointments'
  const isCalendar = currentView === 'calendar'
  const isHistory = currentView === 'history'
  element('#calendar-panel').hidden = !isCalendar
  element('.queue-panel').hidden = isCalendar
  element('.status-overview').hidden = isCalendar || isHistory
  element('#page-title').textContent = isHistory ? 'Service history' : 'Appointments'
  element('#page-description').textContent = isHistory
    ? 'Review completed services recorded for workshop vehicles.'
    : isCalendar
      ? 'View bookings on the workshop calendar.'
      : 'Review upcoming jobs and update the status of each appointment.'
  element('#table-title').textContent = isHistory ? 'Completed services' : 'Appointment queue'
  element('#table-description').textContent = isHistory
    ? 'Service history loaded from the workshop database'
    : 'Active bookings for your workshop'

  const headers = [...document.querySelectorAll('thead th')]
  if (isHistory) {
    headers[0].textContent = 'Service'
    headers[1].textContent = 'Vehicle'
    headers[2].textContent = 'Completed'
    headers[3].textContent = 'Status'
    headers[4].textContent = ''
  } else {
    headers[0].textContent = 'Appointment'
    headers[1].textContent = 'Vehicle'
    headers[2].innerHTML = 'Scheduled <span class="timezone">(SGT)</span>'
    headers[3].textContent = 'Status'
    headers[4].innerHTML = '<span class="sr-only">Action</span>'
  }

  for (const link of document.querySelectorAll('[data-view]')) {
    const active = link.dataset.view === currentView
    if (active) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
  renderRows()
  calendar.render(appointments, { loading: false })
}

function showNotice(message) {
  notice.textContent = message
  notice.hidden = false
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => { notice.hidden = true }, 3500)
}

function openEditor(appointment) {
  editingAppointment = appointment
  editorError.hidden = true
  element('#editor-id').textContent = `Appointment #${appointment.id}`
  const details = element('#editor-details')
  details.replaceChildren(
    make('strong', '', appointment.customer),
    make('span', '', `${appointment.vehicle} · ${appointment.plate}`),
    make('span', '', `${appointment.service} · ${formatDate(appointment.scheduledAt)}`)
  )
  const choices = element('#status-choices')
  choices.replaceChildren(...statuses.map(status => {
    const label = make('label', 'status-option')
    const input = document.createElement('input')
    input.type = 'radio'
    input.name = 'status'
    input.value = status
    input.checked = appointment.status === status
    label.append(input, document.createTextNode(statusLabels[status]))
    return label
  }))
  editor.showModal()
}

async function loadDashboard() {
  refreshButton.disabled = true
  element('#record-count').textContent = 'Loading records…'
  errorLabel.hidden = true
  try {
    const data = await request('/api/staff/dashboard')
    appointments = data.appointments
    services = data.services
    errorDescription.textContent = 'Connected to SQL database'
    errorLabel.hidden = false
    renderMetrics()
    calendar.render(appointments, { loading: false })
    renderRows()
  } catch (error) {
    errorDescription.textContent = 'Database connection failed'
    errorLabel.hidden = false
    rows.replaceChildren()
    empty.hidden = false
    empty.textContent = error.message
    element('#record-count').textContent = 'Records could not be loaded.'
    calendar.render([], { loading: false, error: error.message })
  } finally {
    refreshButton.disabled = false
  }
}

for (const metric of document.querySelectorAll('.metric')) {
  metric.addEventListener('click', () => {
    const status = metric.dataset.status
    statusFilter.value = statusFilter.value === status ? 'all' : status
    for (const button of document.querySelectorAll('.metric')) {
      button.setAttribute('aria-pressed', String(button.dataset.status === statusFilter.value))
    }
    renderRows()
  })
}

search.addEventListener('input', renderRows)
statusFilter.addEventListener('change', () => {
  for (const button of document.querySelectorAll('.metric')) {
    button.setAttribute('aria-pressed', String(button.dataset.status === statusFilter.value))
  }
  renderRows()
})
refreshButton.addEventListener('click', loadDashboard)
element('#calendar-refresh').addEventListener('click', loadDashboard)
window.addEventListener('hashchange', renderView)

for (const id of ['close-editor', 'cancel-editor']) {
  element(`#${id}`).addEventListener('click', () => editor.close())
}

editorForm.addEventListener('submit', async event => {
  event.preventDefault()
  if (!editingAppointment) return
  const selected = editorForm.querySelector('input[name="status"]:checked')
  if (!selected) return
  saveButton.disabled = true
  saveButton.textContent = 'Saving…'
  editorError.hidden = true
  try {
    await request(`/api/appointments/${encodeURIComponent(editingAppointment.id)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: selected.value, revision: editingAppointment.revision })
    })
    editor.close()
    showNotice('Appointment status updated.')
    await loadDashboard()
  } catch (error) {
    editorError.textContent = error.message
    editorError.hidden = false
  } finally {
    saveButton.disabled = false
    saveButton.textContent = 'Save status'
  }
})

statusFilter.value = 'all'
renderView()
loadDashboard()
