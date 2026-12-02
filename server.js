require('dotenv').config();

const express = require('express');
const path = require('node:path');
const db = require('./config/db');

const app = express();
const port = Number(process.env.PORT) || 3000;
const publicDirectory = path.join(__dirname, 'public');
const statuses = new Set(['pending', 'approved', 'rescheduled', 'completed', 'cancelled']);
const appointmentSelect = `
  SELECT
    CAST(a.appointment_id AS CHAR) AS id,
    u.full_name AS customer,
    CONCAT(v.brand, ' ', v.model) AS vehicle,
    v.registration_number AS plate,
    a.service_type AS service,
    COALESCE(a.status, 'pending') AS status,
    DATE_FORMAT(CONCAT(a.appointment_date, ' ', a.appointment_time), '%Y-%m-%dT%H:%i:%s+08:00') AS scheduledAt,
    60 AS scheduledMinutes,
    NULL AS startedAt,
    (SELECT DATE_FORMAT(MAX(sr.service_date), '%Y-%m-%dT00:00:00+08:00')
      FROM service_records sr
      WHERE sr.appointment_id = a.appointment_id) AS completedAt,
    COALESCE(a.status, 'pending') AS revision
  FROM appointments a
  INNER JOIN vehicles v ON v.vehicle_id = a.vehicle_id
  INNER JOIN users u ON u.user_id = v.user_id
`;

async function findAppointment(id) {
  const [rows] = await db.execute(
    appointmentSelect + ' WHERE a.appointment_id = ? LIMIT 1',
    [id]
  );
  return rows[0] ?? null;
}

app.use(express.json());

app.get('/api/health', async (request, response, next) => {
  try {
    await db.execute('SELECT 1');
    response.json({ connected: true });
  } catch (error) {
    next(error);
  }
});

app.get('/api/staff/dashboard', async (request, response, next) => {
  try {
    const [appointments, customers, vehicles, services, reminders] = await Promise.all([
      db.execute(appointmentSelect + ' ORDER BY a.appointment_date ASC, a.appointment_time ASC, a.appointment_id ASC'),
      db.execute(`
        SELECT user_id AS id, full_name AS name, email, phone
        FROM users
        WHERE role = 'customer'
        ORDER BY full_name ASC, user_id ASC
      `),
      db.execute(`
        SELECT
          v.vehicle_id AS id,
          v.registration_number AS registration,
          u.full_name AS owner,
          v.brand AS make,
          v.model,
          v.manufacture_year AS year,
          v.mileage_km AS mileage,
          v.fuel_type AS fuelType
        FROM vehicles v
        INNER JOIN users u ON u.user_id = v.user_id
        ORDER BY v.registration_number ASC, v.vehicle_id ASC
      `),
      db.execute(`
        SELECT
          sr.service_id AS id,
          CONCAT(v.brand, ' ', v.model) AS vehicle,
          v.registration_number AS registration,
          u.full_name AS customer,
          COALESCE(NULLIF(a.service_type, ''), sr.description, 'Service') AS service,
          DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS expectedDate,
          DATE_FORMAT(sr.service_date, '%Y-%m-%d') AS actualDate,
          sr.total_cost AS cost,
          sr.technician_name AS technician,
          sr.description,
          'completed' AS status
        FROM service_records sr
        INNER JOIN vehicles v ON v.vehicle_id = sr.vehicle_id
        INNER JOIN users u ON u.user_id = v.user_id
        LEFT JOIN appointments a ON a.appointment_id = sr.appointment_id
        ORDER BY sr.service_date DESC, sr.service_id DESC
      `),
      db.execute(`
        SELECT
          r.reminder_id AS id,
          CONCAT(v.brand, ' ', v.model) AS vehicle,
          v.registration_number AS registration,
          u.full_name AS owner,
          r.reminder_type AS reminder,
          r.message,
          DATE_FORMAT(r.due_date, '%Y-%m-%d') AS dueDate,
          r.due_mileage_km AS dueMileage,
          COALESCE(r.status, 'pending') AS status
        FROM reminders r
        INNER JOIN vehicles v ON v.vehicle_id = r.vehicle_id
        INNER JOIN users u ON u.user_id = v.user_id
        ORDER BY r.due_date IS NULL, r.due_date ASC, r.reminder_id ASC
      `)
    ]);

    const appointmentRows = appointments[0];
    response.json({
      mode: 'mysql',
      counts: {
        totalAppointments: appointmentRows.length,
        pendingAppointments: appointmentRows.filter(item => item.status === 'pending').length,
        completedServices: services[0].length,
        ongoingServices: appointmentRows.filter(item => item.status === 'approved').length
      },
      appointments: appointmentRows,
      customers: customers[0],
      vehicles: vehicles[0],
      services: services[0],
      reminders: reminders[0]
    });
  } catch (error) {
    next(error);
  }
});

app.get('/api/appointments', async (request, response, next) => {
  try {
    const [appointments] = await db.execute(
      appointmentSelect + ' ORDER BY a.appointment_date ASC, a.appointment_time ASC, a.appointment_id ASC'
    );
    response.json({ mode: 'mysql', appointments });
  } catch (error) {
    next(error);
  }
});

app.patch('/api/appointments/:id/status', async (request, response, next) => {
  const id = request.params.id;
  if (!/^[1-9]\d*$/.test(id)) {
    return response.status(400).json({ error: 'Invalid appointment ID.' });
  }

  const { status, revision } = request.body ?? {};
  if (!statuses.has(status) || !statuses.has(revision)) {
    return response.status(400).json({ error: 'Choose a valid appointment status.' });
  }

  try {
    const [result] = await db.execute(
      `UPDATE appointments
       SET status = ?
       WHERE appointment_id = ? AND COALESCE(status, 'pending') = ?`,
      [status, id, revision]
    );
    if (result.affectedRows === 0) {
      const current = await findAppointment(id);
      if (!current) {
        return response.status(404).json({ error: 'Appointment not found.' });
      }
      return response.status(409).json({
        error: 'This appointment changed. Review the latest status and try again.',
        appointment: current
      });
    }

    const appointment = await findAppointment(id);
    if (!appointment) {
      return response.status(404).json({ error: 'Appointment not found.' });
    }
    return response.json({ appointment });
  } catch (error) {
    return next(error);
  }
});

app.use('/api', (request, response) => {
  response.status(404).json({ error: 'API route not found.' });
});

app.use(express.static(publicDirectory));

app.use((error, request, response, next) => {
  console.error('Request failed:', error);
  if (response.headersSent) return next(error);

  const status = Number.isInteger(error.status) ? error.status : 500;
  response.status(status).json({
    error: status >= 500
      ? 'Database request failed. Check the SQL connection and schema.'
      : 'Invalid request.'
  });
});

if (require.main === module) {
  app.listen(port, '127.0.0.1', () => {
    console.log(`AuToCare running at http://localhost:${port}`);
    console.log('Appointment data is loaded from the configured MySQL database.');
  });
}

module.exports = app;
