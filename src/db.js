const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');
const OFFLINE_THRESHOLD_MS = 2 * 60 * 1000; // 2 minutes

function canonicalUid(uid) {
  return String(uid || '')
    .trim()
    .replace(/[^a-fA-F0-9]/g, '')
    .toUpperCase();
}

function normalizeUid(uid) {
  const clean = canonicalUid(uid);
  if (clean.length >= 8 && clean.length % 2 === 0) {
    return clean.match(/.{2}/g).join(':');
  }
  return String(uid || '').trim().toUpperCase();
}

function minsAgoIso(mins) {
  return new Date(Date.now() - mins * 60 * 1000).toISOString();
}

function secsAgoIso(secs) {
  return new Date(Date.now() - secs * 1000).toISOString();
}

function createSeedData() {
  const rooms = [
    { id: 'ROOM_1', name: 'ICU Ward', shortName: 'Room 1' },
    { id: 'ROOM_2', name: 'Emergency (ER)', shortName: 'Room 2' },
    { id: 'ROOM_3', name: 'Operating Theater', shortName: 'Room 3' },
    { id: 'ROOM_4', name: 'General Ward', shortName: 'Room 4' },
    { id: 'ROOM_5', name: 'Biomedical Storage', shortName: 'Room 5' },
  ];

  const nodes = [
    {
      room_id: 'ROOM_1',
      ip: '192.168.1.101',
      rssi: -54,
      rc522_fw: '0x92',
      last_heartbeat: secsAgoIso(12),
      status: 'online',
    },
    {
      room_id: 'ROOM_2',
      ip: '192.168.1.102',
      rssi: -58,
      rc522_fw: '0x92',
      last_heartbeat: secsAgoIso(18),
      status: 'online',
    },
    {
      room_id: 'ROOM_3',
      ip: '192.168.1.103',
      rssi: -61,
      rc522_fw: '0x92',
      last_heartbeat: secsAgoIso(9),
      status: 'online',
    },
    {
      room_id: 'ROOM_4',
      ip: '192.168.1.104',
      rssi: -65,
      rc522_fw: '0x92',
      last_heartbeat: secsAgoIso(22),
      status: 'online',
    },
    {
      room_id: 'ROOM_5',
      ip: '192.168.1.105',
      rssi: -59,
      rc522_fw: '0x92',
      last_heartbeat: secsAgoIso(15),
      status: 'online',
    },
  ];

  const equipment = [
    // ROOM_1 (6 items)
    { id: 'eq-101', name: 'Defibrillator #01', asset_code: 'EQ-101', tag_uid: 'A4:3F:9C:12', category: 'Life Support', status: 'In Use', current_room_id: 'ROOM_1', previous_room_id: 'ROOM_5', last_scanned_at: minsAgoIso(14) },
    { id: 'eq-104', name: 'Philips MX450 Monitor', asset_code: 'EQ-104', tag_uid: '04:A2:8B:1C', category: 'Monitoring', status: 'In Use', current_room_id: 'ROOM_1', previous_room_id: 'ROOM_1', last_scanned_at: minsAgoIso(2) },
    { id: 'eq-108', name: 'Infusion Pump #04', asset_code: 'EQ-108', tag_uid: 'E3:4A:91:0B', category: 'Infusion', status: 'In Use', current_room_id: 'ROOM_1', previous_room_id: 'ROOM_5', last_scanned_at: minsAgoIso(0.5) },
    { id: 'eq-109', name: 'Ventilator Dräger V500', asset_code: 'EQ-109', tag_uid: '7C:19:4E:33', category: 'Life Support', status: 'In Use', current_room_id: 'ROOM_1', previous_room_id: 'ROOM_1', last_scanned_at: minsAgoIso(35) },
    { id: 'eq-110', name: 'Syringe Pump #03', asset_code: 'EQ-110', tag_uid: '2A:6F:88:D1', category: 'Infusion', status: 'Available', current_room_id: 'ROOM_1', previous_room_id: 'ROOM_4', last_scanned_at: minsAgoIso(48) },
    { id: 'eq-111', name: 'Portable Suction Unit #01', asset_code: 'EQ-111', tag_uid: '91:B0:3D:44', category: 'Life Support', status: 'Available', current_room_id: 'ROOM_1', previous_room_id: 'ROOM_5', last_scanned_at: minsAgoIso(62) },

    // ROOM_2 (5 items)
    { id: 'eq-102', name: 'Defibrillator #02', asset_code: 'EQ-102', tag_uid: 'B8:41:2E:90', category: 'Life Support', status: 'Available', current_room_id: 'ROOM_2', previous_room_id: 'ROOM_5', last_scanned_at: minsAgoIso(6) },
    { id: 'eq-105', name: 'Ultrasound Mindray M9', asset_code: 'EQ-105', tag_uid: '5F:33:A1:7B', category: 'Diagnostics', status: 'In Use', current_room_id: 'ROOM_2', previous_room_id: 'ROOM_4', last_scanned_at: minsAgoIso(11) },
    { id: 'eq-112', name: 'Patient Monitor #05', asset_code: 'EQ-112', tag_uid: 'D1:09:6E:22', category: 'Monitoring', status: 'In Use', current_room_id: 'ROOM_2', previous_room_id: 'ROOM_2', last_scanned_at: minsAgoIso(18) },
    { id: 'eq-113', name: 'ECG Cart GE MAC 2000', asset_code: 'EQ-113', tag_uid: '3E:55:19:A8', category: 'Diagnostics', status: 'Available', current_room_id: 'ROOM_2', previous_room_id: 'ROOM_4', last_scanned_at: minsAgoIso(41) },
    { id: 'eq-114', name: 'Trauma Stretcher #03', asset_code: 'EQ-114', tag_uid: '6B:82:C0:15', category: 'Mobility', status: 'Available', current_room_id: 'ROOM_2', previous_room_id: 'ROOM_5', last_scanned_at: minsAgoIso(75) },

    // ROOM_3 (4 items)
    { id: 'eq-103', name: 'Anesthesia Workstation #01', asset_code: 'EQ-103', tag_uid: 'C2:8D:44:1A', category: 'Life Support', status: 'In Use', current_room_id: 'ROOM_3', previous_room_id: 'ROOM_3', last_scanned_at: minsAgoIso(22) },
    { id: 'eq-115', name: 'Electrosurgical Unit #02', asset_code: 'EQ-115', tag_uid: '8D:47:F2:6C', category: 'Life Support', status: 'In Use', current_room_id: 'ROOM_3', previous_room_id: 'ROOM_5', last_scanned_at: minsAgoIso(30) },
    { id: 'eq-116', name: 'Patient Monitor #03', asset_code: 'EQ-116', tag_uid: '1B:9A:50:E4', category: 'Monitoring', status: 'In Use', current_room_id: 'ROOM_3', previous_room_id: 'ROOM_3', last_scanned_at: minsAgoIso(44) },
    { id: 'eq-117', name: 'Surgical C-Arm Fluoroscopy', asset_code: 'EQ-117', tag_uid: '4C:E1:73:29', category: 'Diagnostics', status: 'Available', current_room_id: 'ROOM_3', previous_room_id: 'ROOM_5', last_scanned_at: minsAgoIso(85) },

    // ROOM_4 (6 items)
    { id: 'eq-107', name: 'Infusion Pump #02', asset_code: 'EQ-107', tag_uid: 'F0:23:9A:11', category: 'Infusion', status: 'In Use', current_room_id: 'ROOM_4', previous_room_id: 'ROOM_4', last_scanned_at: minsAgoIso(9) },
    { id: 'eq-119', name: 'Vital Signs Spot Monitor #04', asset_code: 'EQ-119', tag_uid: 'A8:14:6D:9F', category: 'Monitoring', status: 'Available', current_room_id: 'ROOM_4', previous_room_id: 'ROOM_5', last_scanned_at: minsAgoIso(15) },
    { id: 'eq-120', name: 'Pulse Oximeter Cart #02', asset_code: 'EQ-120', tag_uid: '52:C7:38:B4', category: 'Monitoring', status: 'Available', current_room_id: 'ROOM_4', previous_room_id: 'ROOM_4', last_scanned_at: minsAgoIso(27) },
    { id: 'eq-121', name: 'Nebulizer Compressor #06', asset_code: 'EQ-121', tag_uid: '9E:30:84:7A', category: 'Life Support', status: 'Available', current_room_id: 'ROOM_4', previous_room_id: 'ROOM_5', last_scanned_at: minsAgoIso(52) },
    { id: 'eq-122', name: 'Infusion Pump #06', asset_code: 'EQ-122', tag_uid: '17:F4:2B:60', category: 'Infusion', status: 'In Use', current_room_id: 'ROOM_4', previous_room_id: 'ROOM_1', last_scanned_at: minsAgoIso(68) },
    { id: 'eq-123', name: 'Transfer Wheelchair #01', asset_code: 'EQ-123', tag_uid: 'C9:61:0E:53', category: 'Mobility', status: 'Available', current_room_id: 'ROOM_4', previous_room_id: 'ROOM_5', last_scanned_at: minsAgoIso(95) },

    // ROOM_5 (3 items)
    { id: 'eq-118', name: 'Defibrillator #03', asset_code: 'EQ-118', tag_uid: 'E9:70:2B:34', category: 'Life Support', status: 'Maintenance', current_room_id: 'ROOM_5', previous_room_id: 'ROOM_2', last_scanned_at: minsAgoIso(120) },
    { id: 'eq-124', name: 'Infusion Pump #05', asset_code: 'EQ-124', tag_uid: '44:8B:D3:19', category: 'Infusion', status: 'Available', current_room_id: 'ROOM_5', previous_room_id: 'ROOM_4', last_scanned_at: minsAgoIso(180) },
    { id: 'eq-125', name: 'Bariatric Wheelchair #02', asset_code: 'EQ-125', tag_uid: '72:1E:95:C8', category: 'Mobility', status: 'Available', current_room_id: 'ROOM_5', previous_room_id: 'ROOM_1', last_scanned_at: minsAgoIso(240) },
  ];

  const logs = [
    {
      id: 'log-1008',
      timestamp: minsAgoIso(0.5),
      tag_uid: 'E3:4A:91:0B',
      equipment_id: 'eq-108',
      equipment_name: 'Infusion Pump #04',
      asset_code: 'EQ-108',
      room_id: 'ROOM_1',
      previous_room_id: 'ROOM_5',
      event_type: 'transfer',
      resolved: true,
    },
    {
      id: 'log-1007',
      timestamp: minsAgoIso(2),
      tag_uid: '04:A2:8B:1C',
      equipment_id: 'eq-104',
      equipment_name: 'Philips MX450 Monitor',
      asset_code: 'EQ-104',
      room_id: 'ROOM_1',
      previous_room_id: 'ROOM_1',
      event_type: 'checkin',
      resolved: true,
    },
    {
      id: 'log-1006',
      timestamp: minsAgoIso(3),
      tag_uid: '9B:12:4F:0A',
      equipment_id: null,
      equipment_name: 'Unregistered Tag',
      asset_code: null,
      room_id: 'ROOM_3',
      previous_room_id: null,
      event_type: 'unregistered',
      resolved: false,
    },
    {
      id: 'log-1005',
      timestamp: minsAgoIso(6),
      tag_uid: 'B8:41:2E:90',
      equipment_id: 'eq-102',
      equipment_name: 'Defibrillator #02',
      asset_code: 'EQ-102',
      room_id: 'ROOM_2',
      previous_room_id: 'ROOM_5',
      event_type: 'transfer',
      resolved: true,
    },
    {
      id: 'log-1004',
      timestamp: minsAgoIso(9),
      tag_uid: 'F0:23:9A:11',
      equipment_id: 'eq-107',
      equipment_name: 'Infusion Pump #02',
      asset_code: 'EQ-107',
      room_id: 'ROOM_4',
      previous_room_id: 'ROOM_4',
      event_type: 'checkin',
      resolved: true,
    },
    {
      id: 'log-1003',
      timestamp: minsAgoIso(11),
      tag_uid: '5F:33:A1:7B',
      equipment_id: 'eq-105',
      equipment_name: 'Ultrasound Mindray M9',
      asset_code: 'EQ-105',
      room_id: 'ROOM_2',
      previous_room_id: 'ROOM_4',
      event_type: 'transfer',
      resolved: true,
    },
    {
      id: 'log-1002',
      timestamp: minsAgoIso(14),
      tag_uid: 'A4:3F:9C:12',
      equipment_id: 'eq-101',
      equipment_name: 'Defibrillator #01',
      asset_code: 'EQ-101',
      room_id: 'ROOM_1',
      previous_room_id: 'ROOM_1',
      event_type: 'checkin',
      resolved: true,
    },
    {
      id: 'log-1001',
      timestamp: minsAgoIso(18),
      tag_uid: 'D1:09:6E:22',
      equipment_id: 'eq-112',
      equipment_name: 'Patient Monitor #05',
      asset_code: 'EQ-112',
      room_id: 'ROOM_2',
      previous_room_id: 'ROOM_2',
      event_type: 'checkin',
      resolved: true,
    },
  ];

  return { rooms, nodes, equipment, logs };
}

function ensureDb() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    const seed = createSeedData();
    writeDb(seed);
  }
}

function readDb() {
  ensureDb();
  const raw = fs.readFileSync(DB_PATH, 'utf8');
  return JSON.parse(raw);
}

function writeDb(data) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

function refreshNodeStatuses(db) {
  const now = Date.now();
  let changed = false;
  for (const node of db.nodes) {
    const lastMs = node.last_heartbeat ? new Date(node.last_heartbeat).getTime() : 0;
    const nextStatus = now - lastMs > OFFLINE_THRESHOLD_MS ? 'offline' : 'online';
    if (node.status !== nextStatus) {
      node.status = nextStatus;
      changed = true;
    }
  }
  if (changed) {
    writeDb(db);
  }
  return changed;
}

module.exports = {
  readDb,
  writeDb,
  refreshNodeStatuses,
  normalizeUid,
  canonicalUid,
  OFFLINE_THRESHOLD_MS,
};
