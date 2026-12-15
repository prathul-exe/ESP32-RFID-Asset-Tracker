require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const {
  readDb,
  writeDb,
  refreshNodeStatuses,
  normalizeUid,
  canonicalUid,
} = require('./src/db');
const { addClient, broadcast } = require('./src/sse');

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Helper to process an RFID scan (used by /api/scan and /api/simulate-scan)
function handleScan(roomId, rawUid, { source = 'http', rssi = null } = {}) {
  const db = readDb();
  refreshNodeStatuses(db);

  const room = db.rooms.find((r) => r.id === roomId);
  if (!room) {
    return { error: `Invalid room_id: ${roomId}`, status: 400 };
  }

  const normalizedUid = normalizeUid(rawUid);
  const canon = canonicalUid(rawUid);
  if (!canon) {
    return { error: 'tag_uid is required', status: 400 };
  }

  const now = new Date().toISOString();
  const item = db.equipment.find((eq) => canonicalUid(eq.tag_uid) === canon);

  // Also update node's last_heartbeat if it's actively scanning
  const node = db.nodes.find((n) => n.room_id === roomId);
  if (node) {
    node.last_heartbeat = now;
    node.status = 'online';
    if (typeof rssi === 'number') {
      node.rssi = rssi;
    }
  }

  let logEntry;
  if (item) {
    const prevRoomId = item.current_room_id;
    item.previous_room_id = prevRoomId;
    item.current_room_id = roomId;
    item.last_scanned_at = now;

    const eventType = prevRoomId && prevRoomId !== roomId ? 'transfer' : 'checkin';
    logEntry = {
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: now,
      tag_uid: item.tag_uid,
      equipment_id: item.id,
      equipment_name: item.name,
      asset_code: item.asset_code,
      room_id: roomId,
      previous_room_id: prevRoomId,
      event_type: eventType,
      source,
      resolved: true,
    };
    db.logs.unshift(logEntry);
    writeDb(db);

    const payload = {
      kind: 'registered',
      event_type: eventType,
      log: logEntry,
      equipment: item,
      room,
    };
    broadcast('scan', payload);
    broadcast('equipment_updated', { equipment: item });
    return { status: 200, data: payload };
  } else {
    logEntry = {
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: now,
      tag_uid: normalizedUid,
      equipment_id: null,
      equipment_name: 'Unregistered Tag',
      asset_code: null,
      room_id: roomId,
      previous_room_id: null,
      event_type: 'unregistered',
      source,
      resolved: false,
    };
    db.logs.unshift(logEntry);
    writeDb(db);

    const payload = {
      kind: 'unregistered',
      event_type: 'unregistered',
      log: logEntry,
      tag_uid: normalizedUid,
      room,
    };
    broadcast('scan', payload);
    broadcast('unregistered_tag', payload);
    return { status: 200, data: payload };
  }
}

// 1. POST /api/scan
app.post('/api/scan', (req, res) => {
  const { room_id, tag_uid, source, rssi } = req.body || {};
  if (!room_id || !tag_uid) {
    return res.status(400).json({ error: 'Both room_id and tag_uid are required.' });
  }
  const result = handleScan(String(room_id).trim().toUpperCase(), tag_uid, {
    source: source ? String(source) : 'http',
    rssi: typeof rssi === 'number' ? rssi : null,
  });
  if (result.error) {
    return res.status(result.status).json({ error: result.error });
  }
  return res.json(result.data);
});

// 2. POST /api/heartbeat
app.post('/api/heartbeat', (req, res) => {
  const { room_id, ip, rssi, rc522_fw } = req.body || {};
  if (!room_id) {
    return res.status(400).json({ error: 'room_id is required.' });
  }
  const normalizedRoomId = String(room_id).trim().toUpperCase();
  const db = readDb();
  const node = db.nodes.find((n) => n.room_id === normalizedRoomId);
  if (!node) {
    return res.status(404).json({ error: `Unknown room_id: ${normalizedRoomId}` });
  }

  node.ip = ip || node.ip;
  if (typeof rssi === 'number') node.rssi = rssi;
  if (rc522_fw) node.rc522_fw = String(rc522_fw);
  node.last_heartbeat = new Date().toISOString();
  node.status = 'online';

  writeDb(db);
  broadcast('heartbeat', { node });
  return res.json({ ok: true, node });
});

// 3. GET /api/events (SSE)
app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, timestamp: new Date().toISOString() })}\n\n`);
  addClient(res);

  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
  });
});

// 4. GET /api/dashboard
app.get('/api/dashboard', (req, res) => {
  const db = readDb();
  refreshNodeStatuses(db);

  const todayStr = new Date().toISOString().slice(0, 10);
  const scansToday = db.logs.filter((l) => l.timestamp && l.timestamp.startsWith(todayStr)).length;
  const unresolvedAlerts = db.logs.filter((l) => l.event_type === 'unregistered' && !l.resolved);
  const nodesOnline = db.nodes.filter((n) => n.status === 'online').length;

  const rooms = db.rooms.map((room) => {
    const roomEquipment = db.equipment
      .filter((eq) => eq.current_room_id === room.id)
      .sort((a, b) => new Date(b.last_scanned_at) - new Date(a.last_scanned_at));
    const node = db.nodes.find((n) => n.room_id === room.id) || null;
    const roomLogs = db.logs.filter((l) => l.room_id === room.id);
    const roomUnknownAlerts = unresolvedAlerts.filter((l) => l.room_id === room.id).length;

    return {
      ...room,
      node,
      equipment: roomEquipment,
      equipment_count: roomEquipment.length,
      last_scan_at: roomLogs[0]?.timestamp || roomEquipment[0]?.last_scanned_at || null,
      unknown_alert_count: roomUnknownAlerts,
    };
  });

  const latestHeartbeat = db.nodes
    .map((n) => n.last_heartbeat)
    .filter(Boolean)
    .sort()
    .pop() || null;

  res.json({
    kpis: {
      tracked_equipment: db.equipment.length,
      nodes_online: nodesOnline,
      nodes_total: db.nodes.length,
      scans_today: scansToday,
      total_logs: db.logs.length,
      unknown_alerts: unresolvedAlerts.length,
      last_scan_at: db.logs[0]?.timestamp || null,
      last_heartbeat_at: latestHeartbeat,
    },
    rooms,
    nodes: db.nodes,
    equipment: db.equipment,
    recent_logs: db.logs.slice(0, 20),
  });
});

// 5. Equipment CRUD
app.get('/api/equipment', (req, res) => {
  const db = readDb();
  const { q, room_id, category, status } = req.query;
  let items = db.equipment;

  if (q) {
    const needle = String(q).trim().toLowerCase();
    const canonNeedle = canonicalUid(q).toLowerCase();
    items = items.filter(
      (eq) =>
        eq.name.toLowerCase().includes(needle) ||
        eq.asset_code.toLowerCase().includes(needle) ||
        eq.tag_uid.toLowerCase().includes(needle) ||
        (canonNeedle && canonicalUid(eq.tag_uid).toLowerCase().includes(canonNeedle))
    );
  }
  if (room_id && room_id !== 'ALL') {
    items = items.filter((eq) => eq.current_room_id === room_id);
  }
  if (category && category !== 'ALL') {
    items = items.filter((eq) => eq.category === category);
  }
  if (status && status !== 'ALL') {
    items = items.filter((eq) => eq.status === status);
  }

  res.json({ equipment: items });
});

app.get('/api/equipment/:id', (req, res) => {
  const db = readDb();
  const item = db.equipment.find((eq) => eq.id === req.params.id);
  if (!item) {
    return res.status(404).json({ error: 'Equipment not found.' });
  }
  const timeline = db.logs.filter(
    (l) => l.equipment_id === item.id || canonicalUid(l.tag_uid) === canonicalUid(item.tag_uid)
  );
  res.json({ equipment: item, timeline });
});

app.post('/api/equipment', (req, res) => {
  const { name, asset_code, tag_uid, category, status, current_room_id } = req.body || {};
  if (!name || !asset_code || !tag_uid || !current_room_id) {
    return res.status(400).json({ error: 'name, asset_code, tag_uid, and current_room_id are required.' });
  }

  const db = readDb();
  const room = db.rooms.find((r) => r.id === current_room_id);
  if (!room) {
    return res.status(400).json({ error: `Invalid room_id: ${current_room_id}` });
  }

  const canon = canonicalUid(tag_uid);
  if (!canon) {
    return res.status(400).json({ error: 'Invalid tag_uid.' });
  }

  const duplicate = db.equipment.find((eq) => canonicalUid(eq.tag_uid) === canon);
  if (duplicate) {
    return res.status(409).json({
      error: `RFID Tag UID ${normalizeUid(tag_uid)} is already assigned to ${duplicate.name} (${duplicate.asset_code}).`,
    });
  }

  const now = new Date().toISOString();
  const newItem = {
    id: `eq-${Date.now()}`,
    name: String(name).trim(),
    asset_code: String(asset_code).trim().toUpperCase(),
    tag_uid: normalizeUid(tag_uid),
    category: category || 'Monitoring',
    status: status || 'Available',
    current_room_id,
    previous_room_id: current_room_id,
    last_scanned_at: now,
  };

  db.equipment.unshift(newItem);

  // Resolve any unregistered tag alerts for this UID
  for (const log of db.logs) {
    if (log.event_type === 'unregistered' && canonicalUid(log.tag_uid) === canon) {
      log.resolved = true;
    }
  }

  db.logs.unshift({
    id: `log-${Date.now()}`,
    timestamp: now,
    tag_uid: newItem.tag_uid,
    equipment_id: newItem.id,
    equipment_name: newItem.name,
    asset_code: newItem.asset_code,
    room_id: newItem.current_room_id,
    previous_room_id: newItem.current_room_id,
    event_type: 'registered',
    resolved: true,
  });

  writeDb(db);
  broadcast('equipment_updated', { action: 'created', equipment: newItem });
  res.status(201).json({ equipment: newItem });
});

app.put('/api/equipment/:id', (req, res) => {
  const db = readDb();
  const idx = db.equipment.findIndex((eq) => eq.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ error: 'Equipment not found.' });
  }

  const existing = db.equipment[idx];
  const { name, asset_code, tag_uid, category, status, current_room_id } = req.body || {};

  if (tag_uid) {
    const canon = canonicalUid(tag_uid);
    const duplicate = db.equipment.find(
      (eq) => eq.id !== existing.id && canonicalUid(eq.tag_uid) === canon
    );
    if (duplicate) {
      return res.status(409).json({
        error: `RFID Tag UID ${normalizeUid(tag_uid)} is already assigned to ${duplicate.name}.`,
      });
    }
    existing.tag_uid = normalizeUid(tag_uid);
  }

  if (current_room_id) {
    const room = db.rooms.find((r) => r.id === current_room_id);
    if (!room) {
      return res.status(400).json({ error: `Invalid room_id: ${current_room_id}` });
    }
    if (existing.current_room_id !== current_room_id) {
      existing.previous_room_id = existing.current_room_id;
      existing.current_room_id = current_room_id;
    }
  }

  if (name) existing.name = String(name).trim();
  if (asset_code) existing.asset_code = String(asset_code).trim().toUpperCase();
  if (category) existing.category = category;
  if (status) existing.status = status;

  db.equipment[idx] = existing;
  writeDb(db);
  broadcast('equipment_updated', { action: 'updated', equipment: existing });
  res.json({ equipment: existing });
});

app.delete('/api/equipment/:id', (req, res) => {
  const db = readDb();
  const idx = db.equipment.findIndex((eq) => eq.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ error: 'Equipment not found.' });
  }
  const [removed] = db.equipment.splice(idx, 1);
  writeDb(db);
  broadcast('equipment_updated', { action: 'deleted', equipment: removed });
  res.json({ ok: true, removed });
});

// 6. Rooms GET / PUT
app.get('/api/rooms', (req, res) => {
  const db = readDb();
  res.json({ rooms: db.rooms });
});

app.put('/api/rooms', (req, res) => {
  const updates = req.body?.rooms;
  if (!Array.isArray(updates)) {
    return res.status(400).json({ error: 'rooms array is required.' });
  }
  const db = readDb();
  for (const upd of updates) {
    const room = db.rooms.find((r) => r.id === upd.id);
    if (room && upd.name && String(upd.name).trim()) {
      room.name = String(upd.name).trim();
    }
  }
  writeDb(db);
  broadcast('room_updated', { rooms: db.rooms });
  res.json({ rooms: db.rooms });
});

app.put('/api/rooms/:roomId', (req, res) => {
  const { name } = req.body || {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Room name is required.' });
  }
  const db = readDb();
  const room = db.rooms.find((r) => r.id === req.params.roomId);
  if (!room) {
    return res.status(404).json({ error: 'Room not found.' });
  }
  room.name = String(name).trim();
  writeDb(db);
  broadcast('room_updated', { room, rooms: db.rooms });
  res.json({ room });
});

// 7. Logs & CSV Export
function filterLogs(logs, query) {
  const { room_id, event_type, q } = query || {};
  let filtered = logs;
  if (room_id && room_id !== 'ALL') {
    filtered = filtered.filter((l) => l.room_id === room_id || l.previous_room_id === room_id);
  }
  if (event_type && event_type !== 'ALL') {
    filtered = filtered.filter((l) => l.event_type === event_type);
  }
  if (q) {
    const needle = String(q).trim().toLowerCase();
    filtered = filtered.filter(
      (l) =>
        (l.equipment_name && l.equipment_name.toLowerCase().includes(needle)) ||
        (l.asset_code && l.asset_code.toLowerCase().includes(needle)) ||
        (l.tag_uid && l.tag_uid.toLowerCase().includes(needle)) ||
        (l.room_id && l.room_id.toLowerCase().includes(needle))
    );
  }
  return filtered;
}

app.get('/api/logs', (req, res) => {
  const db = readDb();
  const logs = filterLogs(db.logs, req.query);
  res.json({ logs });
});

app.get('/api/logs/export', (req, res) => {
  const db = readDb();
  const logs = filterLogs(db.logs, req.query);

  const escapeCsv = (val) => {
    const str = val == null ? '' : String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    'Log ID',
    'Timestamp',
    'Event Type',
    'Equipment Name',
    'Asset Code',
    'RFID Tag UID',
    'Previous Room',
    'Current Room',
    'Resolved',
  ];
  const rows = logs.map((l) => [
    l.id,
    l.timestamp,
    l.event_type,
    l.equipment_name,
    l.asset_code || '',
    l.tag_uid,
    l.previous_room_id || '',
    l.room_id,
    l.resolved ? 'Yes' : 'No',
  ]);

  const csv = [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="medtrack-scan-logs.csv"');
  res.send(csv);
});

// 8. POST /api/simulate-scan
app.post('/api/simulate-scan', (req, res) => {
  const db = readDb();
  const { room_id, tag_uid, unknown } = req.body || {};

  let targetRoomId = room_id;
  let targetUid = tag_uid;

  if (unknown) {
    const randHex = () =>
      Math.floor(Math.random() * 256)
        .toString(16)
        .padStart(2, '0')
        .toUpperCase();
    targetUid = `${randHex()}:${randHex()}:${randHex()}:${randHex()}`;
    targetRoomId = targetRoomId || db.rooms[Math.floor(Math.random() * db.rooms.length)].id;
  } else if (!targetUid) {
    const randomEq = db.equipment[Math.floor(Math.random() * db.equipment.length)];
    targetUid = randomEq.tag_uid;
    if (!targetRoomId) {
      const otherRooms = db.rooms.filter((r) => r.id !== randomEq.current_room_id);
      targetRoomId = otherRooms[Math.floor(Math.random() * otherRooms.length)].id;
    }
  } else if (!targetRoomId) {
    targetRoomId = db.rooms[Math.floor(Math.random() * db.rooms.length)].id;
  }

  const result = handleScan(targetRoomId, targetUid);
  if (result.error) {
    return res.status(result.status).json({ error: result.error });
  }
  return res.json(result.data);
});

// Background monitor for offline ESP32 nodes (> 2 minutes without heartbeat)
setInterval(() => {
  try {
    const db = readDb();
    const changed = refreshNodeStatuses(db);
    if (changed) {
      broadcast('heartbeat', { nodes: db.nodes });
    }
  } catch (err) {
    console.error('Node status check error:', err.message);
  }
}, 15000);

app.listen(PORT, () => {
  readDb(); // Ensure data/db.json is seeded on startup
  console.log(`MedTrack RFID server running at http://localhost:${PORT}`);
});
