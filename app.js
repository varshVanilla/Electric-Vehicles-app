
const express = require('express');
const path = require('path');
require('dotenv').config();

const db = require('./config/db');

const app = express();
const PORT = process.env.PORT || 3000;


// ==========================================
// 1. MIDDLEWARE
// ==========================================

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve frontend files from the public folder
app.use(express.static(path.join(__dirname, 'public')));


// ==========================================
// 2. HOMEPAGE
// ==========================================

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});


// ==========================================
// 3. TEST TIDB CLOUD CONNECTION
// ==========================================

app.get('/api/db-test', async (req, res) => {

  try {

    const [rows] = await db.query(
      'SELECT 1 AS connection_test'
    );

    res.json({
      success: true,
      message: 'Connected successfully to TiDB Cloud!',
      result: rows
    });

  } catch (error) {

    console.error('TiDB connection error:', error.message);

    res.status(500).json({
      success: false,
      message: 'Database connection failed.'
    });

  }

});


// ==========================================
// 4. STAFF DASHBOARD API
// ==========================================

app.get('/api/staff/dashboard', async (req, res) => {

  try {

    // ----------------------------------
    // A. TOTAL APPOINTMENTS
    // ----------------------------------

    const [totalRows] = await db.query(`
            SELECT COUNT(*) AS totalAppointments
            FROM appointments
        `);


    // ----------------------------------
    // B. PENDING APPOINTMENTS
    // ----------------------------------

    const [pendingRows] = await db.query(`
            SELECT COUNT(*) AS pendingAppointments
            FROM appointments
            WHERE LOWER(status) = 'pending'
        `);


    // ----------------------------------
    // C. COMPLETED SERVICES
    // ----------------------------------

    const [completedRows] = await db.query(`
            SELECT COUNT(*) AS completedServices
            FROM service_records
        `);


    // ----------------------------------
    // D. ONGOING SERVICES
    // ----------------------------------

    const [ongoingRows] = await db.query(`
            SELECT COUNT(*) AS ongoingServices
            FROM appointments
            WHERE LOWER(status) IN ('ongoing', 'in progress')
        `);


    // ----------------------------------
    // E. APPOINTMENTS
    // ----------------------------------

    const [appointmentRows] = await db.query(`
            SELECT
                a.appointment_id AS id,
                u.full_name AS customer,
                v.registration_number AS vehicle,
                DATE_FORMAT(
                    a.appointment_date,
                    '%Y-%m-%d'
                ) AS date,
                a.appointment_time AS time,
                a.service_type AS service,
                a.status AS status,
                a.notes AS notes

            FROM appointments a

            INNER JOIN vehicles v
                ON a.vehicle_id = v.vehicle_id

            INNER JOIN users u
                ON v.user_id = u.user_id

            ORDER BY
                a.appointment_date DESC,
                a.appointment_time DESC
        `);


    // ----------------------------------
    // F. CUSTOMERS
    // ----------------------------------

    const [customerRows] = await db.query(`
            SELECT
                user_id AS id,
                full_name AS name,
                email,
                phone

            FROM users

            WHERE LOWER(role) = 'customer'

            ORDER BY full_name ASC
        `);


    // ----------------------------------
    // G. VEHICLES
    // ----------------------------------

    const [vehicleRows] = await db.query(`
            SELECT
                v.registration_number AS registration,
                u.full_name AS owner,
                v.brand AS make,
                v.model AS model,
                v.manufacture_year AS year

            FROM vehicles v

            INNER JOIN users u
                ON v.user_id = u.user_id

            ORDER BY v.registration_number ASC
        `);


    // ----------------------------------
    // H. SERVICE RECORDS
    // ----------------------------------

    const [serviceRows] = await db.query(`
            SELECT
                sr.service_id AS id,
                v.registration_number AS vehicle,

                COALESCE(
                    a.service_type,
                    sr.description,
                    'Service'
                ) AS service,

                DATE_FORMAT(
                    a.appointment_date,
                    '%Y-%m-%d'
                ) AS expectedDate,

                DATE_FORMAT(
                    sr.service_date,
                    '%Y-%m-%d'
                ) AS actualDate,

                sr.total_cost AS cost,

                'Completed' AS status,

                sr.mileage_km AS mileage,
                sr.technician_name AS technician

            FROM service_records sr

            INNER JOIN vehicles v
                ON sr.vehicle_id = v.vehicle_id

            LEFT JOIN appointments a
                ON sr.appointment_id = a.appointment_id

            ORDER BY sr.service_date DESC
        `);


    // ----------------------------------
    // I. MAINTENANCE REMINDERS
    // ----------------------------------

    const [reminderRows] = await db.query(`
            SELECT
                v.registration_number AS vehicle,
                r.reminder_type AS reminder,

                DATE_FORMAT(
                    r.due_date,
                    '%Y-%m-%d'
                ) AS dueDate,

                r.status AS status,
                r.message AS message,
                r.due_mileage_km AS dueMileage

            FROM reminders r

            INNER JOIN vehicles v
                ON r.vehicle_id = v.vehicle_id

            ORDER BY r.due_date ASC
        `);


    // ----------------------------------
    // J. SEND DATA TO FRONTEND
    // ----------------------------------

    res.json({

      counts: {

        totalAppointments:
          Number(totalRows[0].totalAppointments),

        pendingAppointments:
          Number(pendingRows[0].pendingAppointments),

        completedServices:
          Number(completedRows[0].completedServices),

        ongoingServices:
          Number(ongoingRows[0].ongoingServices)

      },

      appointments: appointmentRows,

      customers: customerRows,

      vehicles: vehicleRows,

      services: serviceRows,

      reminders: reminderRows

    });

  } catch (error) {

    console.error(
      'Staff dashboard error:',
      error.message
    );

    res.status(500).json({

      success: false,

      message: 'Unable to retrieve dashboard data.'

    });

  }

});


require('dotenv').config();

const app = require('./server');
const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '127.0.0.1';

app.listen(port, host, () => {
  console.log(`AuToCare running at http://localhost:${port}`);
  console.log('Workshop data is loaded from the configured SQL database.');
});
