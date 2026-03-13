const express = require('express');
const cors = require('cors');
const Database = require('better-sqlite3');
const path = require('path');

const app = express();
const PORT = 3001;

app.use(cors());
app.use(express.json());

// Initialize SQLite DB
const db = new Database(path.join(__dirname, 'waste.db'));

// Create tables and seed data
db.exec(`
  CREATE TABLE IF NOT EXISTS Zone (
    zone_id INTEGER PRIMARY KEY AUTOINCREMENT,
    zone_name TEXT NOT NULL,
    city TEXT NOT NULL,
    area_sqkm REAL,
    supervisor_id INTEGER
  );

  CREATE TABLE IF NOT EXISTS Collector (
    collector_id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT UNIQUE NOT NULL,
    vehicle_no TEXT,
    zone_id INTEGER,
    status TEXT DEFAULT 'active',
    joined_date TEXT,
    FOREIGN KEY (zone_id) REFERENCES Zone(zone_id)
  );

  CREATE TABLE IF NOT EXISTS Bin (
    bin_id INTEGER PRIMARY KEY AUTOINCREMENT,
    zone_id INTEGER NOT NULL,
    location_lat REAL NOT NULL,
    location_lng REAL NOT NULL,
    bin_type TEXT NOT NULL,
    fill_level INTEGER DEFAULT 0,
    last_updated TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (zone_id) REFERENCES Zone(zone_id)
  );

  CREATE TABLE IF NOT EXISTS Citizen (
    citizen_id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT UNIQUE,
    email TEXT UNIQUE,
    zone_id INTEGER,
    registered_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (zone_id) REFERENCES Zone(zone_id)
  );

  CREATE TABLE IF NOT EXISTS Complaint (
    complaint_id INTEGER PRIMARY KEY AUTOINCREMENT,
    citizen_id INTEGER NOT NULL,
    bin_id INTEGER NOT NULL,
    description TEXT,
    status TEXT DEFAULT 'open',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    resolved_at TEXT,
    FOREIGN KEY (citizen_id) REFERENCES Citizen(citizen_id),
    FOREIGN KEY (bin_id) REFERENCES Bin(bin_id)
  );

  CREATE TABLE IF NOT EXISTS Schedule (
    schedule_id INTEGER PRIMARY KEY AUTOINCREMENT,
    zone_id INTEGER NOT NULL,
    collector_id INTEGER NOT NULL,
    pickup_day TEXT NOT NULL,
    pickup_time TEXT NOT NULL,
    FOREIGN KEY (zone_id) REFERENCES Zone(zone_id),
    FOREIGN KEY (collector_id) REFERENCES Collector(collector_id)
  );

  CREATE TABLE IF NOT EXISTS Collection_Log (
    log_id INTEGER PRIMARY KEY AUTOINCREMENT,
    bin_id INTEGER NOT NULL,
    collector_id INTEGER NOT NULL,
    collected_at TEXT DEFAULT CURRENT_TIMESTAMP,
    weight_kg REAL,
    waste_type TEXT,
    FOREIGN KEY (bin_id) REFERENCES Bin(bin_id),
    FOREIGN KEY (collector_id) REFERENCES Collector(collector_id)
  );
`);

// Seed data only if empty
const zoneCount = db.prepare('SELECT COUNT(*) as c FROM Zone').get().c;
if (zoneCount === 0) {
  db.exec(`
    INSERT INTO Zone (zone_name, city, area_sqkm) VALUES
      ('Shivajinagar', 'Pune', 12.5),
      ('Kothrud', 'Pune', 18.2),
      ('Hadapsar', 'Pune', 22.0);

    INSERT INTO Collector (name, phone, vehicle_no, zone_id, status, joined_date) VALUES
      ('Ramesh Patil',  '9876543210', 'MH12AB1234', 1, 'active', '2023-01-10'),
      ('Suresh Yadav',  '9876543211', 'MH12CD5678', 2, 'active', '2022-06-15'),
      ('Anita Desai',   '9876543212', 'MH12EF9012', 3, 'active', '2023-03-20');

    UPDATE Zone SET supervisor_id = 1 WHERE zone_id = 1;
    UPDATE Zone SET supervisor_id = 2 WHERE zone_id = 2;
    UPDATE Zone SET supervisor_id = 3 WHERE zone_id = 3;

    INSERT INTO Bin (zone_id, location_lat, location_lng, bin_type, fill_level) VALUES
      (1, 18.530000, 73.847800, 'general',    75),
      (1, 18.531200, 73.848500, 'recyclable', 40),
      (2, 18.508000, 73.806500, 'organic',    90),
      (3, 18.512000, 73.930000, 'general',    20),
      (2, 18.509500, 73.810000, 'hazardous',  55),
      (3, 18.514000, 73.935000, 'recyclable', 65);

    INSERT INTO Citizen (name, phone, email, zone_id) VALUES
      ('Priya Sharma',  '9900011111', 'priya@example.com',  1),
      ('Amit Kulkarni', '9900022222', 'amit@example.com',   2),
      ('Sneha Joshi',   '9900033333', 'sneha@example.com',  1),
      ('Rahul Mehta',   '9900044444', 'rahul@example.com',  3);

    INSERT INTO Schedule (zone_id, collector_id, pickup_day, pickup_time) VALUES
      (1, 1, 'Mon', '07:00'),
      (1, 1, 'Thu', '07:00'),
      (2, 2, 'Tue', '08:00'),
      (3, 3, 'Wed', '06:30');

    INSERT INTO Collection_Log (bin_id, collector_id, weight_kg, waste_type, collected_at) VALUES
      (1, 1, 45.5, 'general',    '2025-03-10 07:30:00'),
      (2, 1, 30.0, 'recyclable', '2025-03-10 07:50:00'),
      (3, 2, 52.3, 'organic',    '2025-03-11 08:15:00'),
      (4, 3, 18.7, 'general',    '2025-03-11 06:45:00'),
      (1, 1, 40.2, 'general',    '2025-03-13 07:30:00'),
      (5, 2, 22.0, 'hazardous',  '2025-03-12 08:30:00');

    INSERT INTO Complaint (citizen_id, bin_id, description, status) VALUES
      (1, 1, 'Bin is overflowing near the market area', 'open'),
      (2, 3, 'Organic bin has not been collected for 3 days', 'in_progress'),
      (3, 2, 'Recyclable bin is damaged', 'resolved'),
      (4, 4, 'Bad smell coming from general bin', 'open');
  `);
}

// ─── DASHBOARD STATS ────────────────────────────────────────────────
app.get('/api/stats', (req, res) => {
  const totalBins     = db.prepare('SELECT COUNT(*) as c FROM Bin').get().c;
  const criticalBins  = db.prepare('SELECT COUNT(*) as c FROM Bin WHERE fill_level > 80').get().c;
  const openComplaints= db.prepare("SELECT COUNT(*) as c FROM Complaint WHERE status='open'").get().c;
  const activeCollectors = db.prepare("SELECT COUNT(*) as c FROM Collector WHERE status='active'").get().c;
  const totalCollections = db.prepare('SELECT COUNT(*) as c FROM Collection_Log').get().c;
  const totalWeight   = db.prepare('SELECT ROUND(SUM(weight_kg),1) as w FROM Collection_Log').get().w || 0;
  res.json({ totalBins, criticalBins, openComplaints, activeCollectors, totalCollections, totalWeight });
});

// ─── BINS ────────────────────────────────────────────────────────────
app.get('/api/bins', (req, res) => {
  const bins = db.prepare(`
    SELECT b.*, z.zone_name FROM Bin b JOIN Zone z ON b.zone_id = z.zone_id
    ORDER BY b.fill_level DESC
  `).all();
  res.json(bins);
});

app.post('/api/bins', (req, res) => {
  const { zone_id, location_lat, location_lng, bin_type, fill_level } = req.body;
  const stmt = db.prepare('INSERT INTO Bin (zone_id, location_lat, location_lng, bin_type, fill_level) VALUES (?,?,?,?,?)');
  const info = stmt.run(zone_id, location_lat, location_lng, bin_type, fill_level || 0);
  res.json({ bin_id: info.lastInsertRowid, message: 'Bin added' });
});

app.put('/api/bins/:id/fill', (req, res) => {
  const { fill_level } = req.body;
  db.prepare('UPDATE Bin SET fill_level=?, last_updated=CURRENT_TIMESTAMP WHERE bin_id=?').run(fill_level, req.params.id);
  res.json({ message: 'Fill level updated' });
});

app.delete('/api/bins/:id', (req, res) => {
  db.prepare('DELETE FROM Bin WHERE bin_id=?').run(req.params.id);
  res.json({ message: 'Bin removed' });
});

// ─── COLLECTORS ───────────────────────────────────────────────────────
app.get('/api/collectors', (req, res) => {
  const collectors = db.prepare(`
    SELECT c.*, z.zone_name FROM Collector c LEFT JOIN Zone z ON c.zone_id = z.zone_id
    ORDER BY c.name
  `).all();
  res.json(collectors);
});

app.post('/api/collectors', (req, res) => {
  const { name, phone, vehicle_no, zone_id, joined_date } = req.body;
  const stmt = db.prepare('INSERT INTO Collector (name, phone, vehicle_no, zone_id, joined_date) VALUES (?,?,?,?,?)');
  const info = stmt.run(name, phone, vehicle_no, zone_id, joined_date);
  res.json({ collector_id: info.lastInsertRowid, message: 'Collector added' });
});

app.put('/api/collectors/:id/status', (req, res) => {
  const { status } = req.body;
  db.prepare('UPDATE Collector SET status=? WHERE collector_id=?').run(status, req.params.id);
  res.json({ message: 'Status updated' });
});

// ─── COMPLAINTS ───────────────────────────────────────────────────────
app.get('/api/complaints', (req, res) => {
  const complaints = db.prepare(`
    SELECT cp.*, ct.name AS citizen_name, b.bin_type, z.zone_name
    FROM Complaint cp
    JOIN Citizen ct ON cp.citizen_id = ct.citizen_id
    JOIN Bin b ON cp.bin_id = b.bin_id
    JOIN Zone z ON b.zone_id = z.zone_id
    ORDER BY cp.created_at DESC
  `).all();
  res.json(complaints);
});

app.post('/api/complaints', (req, res) => {
  const { citizen_id, bin_id, description } = req.body;
  const stmt = db.prepare('INSERT INTO Complaint (citizen_id, bin_id, description) VALUES (?,?,?)');
  const info = stmt.run(citizen_id, bin_id, description);
  res.json({ complaint_id: info.lastInsertRowid, message: 'Complaint filed' });
});

app.put('/api/complaints/:id/status', (req, res) => {
  const { status } = req.body;
  const resolved = status === 'resolved' ? new Date().toISOString() : null;
  db.prepare('UPDATE Complaint SET status=?, resolved_at=? WHERE complaint_id=?').run(status, resolved, req.params.id);
  res.json({ message: 'Complaint updated' });
});

// ─── COLLECTION LOGS ──────────────────────────────────────────────────
app.get('/api/logs', (req, res) => {
  const logs = db.prepare(`
    SELECT cl.*, c.name AS collector_name, b.bin_type, z.zone_name
    FROM Collection_Log cl
    JOIN Collector c ON cl.collector_id = c.collector_id
    JOIN Bin b ON cl.bin_id = b.bin_id
    JOIN Zone z ON b.zone_id = z.zone_id
    ORDER BY cl.collected_at DESC LIMIT 50
  `).all();
  res.json(logs);
});

app.post('/api/logs', (req, res) => {
  const { bin_id, collector_id, weight_kg, waste_type } = req.body;
  db.prepare('INSERT INTO Collection_Log (bin_id, collector_id, weight_kg, waste_type) VALUES (?,?,?,?)').run(bin_id, collector_id, weight_kg, waste_type);
  db.prepare('UPDATE Bin SET fill_level=0, last_updated=CURRENT_TIMESTAMP WHERE bin_id=?').run(bin_id);
  res.json({ message: 'Collection logged, bin reset to 0%' });
});

// ─── ZONES ────────────────────────────────────────────────────────────
app.get('/api/zones', (req, res) => {
  const zones = db.prepare('SELECT * FROM Zone').all();
  res.json(zones);
});

// ─── SCHEDULE ─────────────────────────────────────────────────────────
app.get('/api/schedules', (req, res) => {
  const schedules = db.prepare(`
    SELECT s.*, z.zone_name, c.name AS collector_name
    FROM Schedule s
    JOIN Zone z ON s.zone_id = z.zone_id
    JOIN Collector c ON s.collector_id = c.collector_id
    ORDER BY s.pickup_day, s.pickup_time
  `).all();
  res.json(schedules);
});

// ─── CITIZENS ─────────────────────────────────────────────────────────
app.get('/api/citizens', (req, res) => {
  const citizens = db.prepare(`
    SELECT ct.*, z.zone_name FROM Citizen ct LEFT JOIN Zone z ON ct.zone_id = z.zone_id
  `).all();
  res.json(citizens);
});

app.post('/api/citizens', (req, res) => {
  const { name, phone, email, zone_id } = req.body;
  const stmt = db.prepare('INSERT INTO Citizen (name, phone, email, zone_id) VALUES (?,?,?,?)');
  const info = stmt.run(name, phone, email, zone_id);
  res.json({ citizen_id: info.lastInsertRowid, message: 'Citizen registered' });
});

app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
