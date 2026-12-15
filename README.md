# MedTrack RFID — 5-Room Medical Equipment Tracker

A real-time, 5-room hospital medical equipment tracking system powered by **5× ESP32 + RC522 (13.56 MHz) RFID reader nodes**, a **Node.js + Express + Server-Sent Events (SSE)** backend with zero native build dependencies, and a clean clinical web dashboard.

---

## Key Features

- **5-Room Live Tracking (`ROOM_1` – `ROOM_5`):** Monitor ICU Ward, Emergency (ER), Operating Theater, General Ward, and Biomedical Storage in real time.
- **Real-Time SSE Updates:** Instant UI updates, room card highlight animations, and toast notifications when an RFID tag is tapped—no page refresh required.
- **Unregistered Tag Detection:** Unknown RFID taps trigger an amber alert with a **1-click "Register Tag"** workflow.
- **Scan-from-ESP32 Registration Mode:** Click **Scan from ESP32** in the Register Equipment modal and tap any tag on a physical reader (or simulate a tap) to auto-fill the UID.
- **ESP32 Node Telemetry & Offline Detection:** Tracks IP address, Wi-Fi RSSI, RC522 firmware version (`0x92`), and heartbeat freshness—automatically marking nodes offline if silent for > 2 minutes.
- **Global Quick-Locate & Asset Drawer:** Search equipment by name, asset code, or RFID UID and inspect its full movement timeline.
- **Filterable Audit Logs & CSV Export:** Filter scan events by room, event type, or search query and download a real CSV report.
- **Hardware-Free Demo Mode:** Built-in **Simulate RFID Tap** control and `POST /api/simulate-scan` endpoint for instant testing without physical hardware.

---

## System Architecture

```mermaid
flowchart LR
  subgraph Hardware["5× Hospital Rooms (ESP32 + RC522 13.56 MHz)"]
    N1["ROOM_1: ICU Ward"]
    N2["ROOM_2: Emergency (ER)"]
    N3["ROOM_3: Operating Theater"]
    N4["ROOM_4: General Ward"]
    N5["ROOM_5: Biomedical Storage"]
  end

  subgraph Backend["Node.js + Express Server"]
    API["REST API (/api/scan, /api/heartbeat, CRUD)"]
    DB[("data/db.json")]
    SSE["SSE Stream (/api/events)"]
  end

  subgraph Frontend["Web Dashboard (public/)"]
    UI["Live Rooms • Locator • Nodes • Logs • Settings"]
  end

  N1 & N2 & N3 & N4 & N5 -->|"HTTP POST /api/scan & /api/heartbeat"| API
  API <-->|"Safe JSON Read/Write"| DB
  API -->|"Broadcast Events"| SSE
  SSE -->|"Real-Time Push"| UI
  UI -->|"REST Fetch / CSV Export"| API
```

---

## Bill of Materials (BOM)

| Qty | Component | Notes |
| --- | --- | --- |
| 5 | ESP32 DevKit v1 (or compatible ESP32-WROOM-32) | 2.4 GHz Wi-Fi + VSPI |
| 5 | MFRC522 (RC522) 13.56 MHz RFID Reader Module | SPI interface, 3.3V logic |
| 25+ | 13.56 MHz MIFARE Classic / NTAG213 RFID Stickers | Attached to medical assets |
| 5 | USB-C / Micro-USB 5V Power Adapters + Cables | For powering each room node |
| 35 | Female-to-Female Jumper Wires | 7 wires per ESP32–RC522 pair |

---

## ESP32-to-RC522 Wiring Table (VSPI)

> **Important:** Power the RC522 strictly from **3V3**. Do **not** connect it to 5V.

| RC522 Pin | ESP32 GPIO | Function |
| --- | --- | --- |
| `SDA (SS)` | `GPIO 5` | SPI Chip Select |
| `SCK` | `GPIO 18` | SPI Clock |
| `MOSI` | `GPIO 23` | SPI Master Out |
| `MISO` | `GPIO 19` | SPI Master In |
| `RST` | `GPIO 22` | Reset |
| `3.3V` | `3V3` | 3.3V Power |
| `GND` | `GND` | Ground |

---

## Quick Start

### 1. Run the Backend & Web Dashboard

```bash
git clone https://github.com/your-username/ESP32-RFID-Asset-Tracker.git
cd ESP32-RFID-Asset-Tracker
cp .env.example .env
npm install
npm start
```

Open `http://localhost:5000` in your browser. On first run, `data/db.json` is automatically seeded with 5 rooms, 5 online ESP32 nodes, 24 medical assets, and sample scan logs.

### 2. Flash the 5 ESP32 + RC522 Nodes

1. Install the **MFRC522** library (by GithubCommunity) in the Arduino IDE Library Manager, along with the **ESP32** board package.
2. Open `firmware/esp32_rfid_node/esp32_rfid_node.ino`.
3. Copy `firmware/esp32_rfid_node/config.example.h` to `firmware/esp32_rfid_node/config.h`.
4. Edit `config.h` with your 2.4 GHz Wi-Fi credentials, your server's LAN IP (`http://<SERVER_IP>:5000`), and set `ROOM_ID` (`"ROOM_1"` through `"ROOM_5"`) for each board before flashing.

---

## REST API & SSE Reference

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/scan` | Body: `{ "room_id": "ROOM_1", "tag_uid": "A43F9C12" }`. Records room transfer/check-in or logs an unregistered tag and broadcasts via SSE. |
| `POST` | `/api/heartbeat` | Body: `{ "room_id": "ROOM_1", "ip": "192.168.1.101", "rssi": -58, "rc522_fw": "0x92" }`. Updates node telemetry and online status. |
| `GET` | `/api/events` | Server-Sent Events stream (`scan`, `heartbeat`, `equipment_updated`, `room_updated`). |
| `GET` | `/api/dashboard` | Returns KPIs, all 5 rooms with equipment, node health, and recent logs. |
| `GET` | `/api/equipment` | List/filter equipment (`?q=`, `?room_id=`, `?category=`, `?status=`). |
| `POST` | `/api/equipment` | Register new equipment (enforces unique `tag_uid`). |
| `PUT` | `/api/equipment/:id` | Update equipment details or room assignment. |
| `DELETE` | `/api/equipment/:id` | Delete equipment record. |
| `GET/PUT` | `/api/rooms` | View or batch-rename `ROOM_1`–`ROOM_5` (`PUT /api/rooms/:roomId` also supported). |
| `GET` | `/api/logs` | Filterable scan audit logs (`?room_id=`, `?event_type=`, `?q=`). |
| `GET` | `/api/logs/export` | Downloads filtered scan logs as `medtrack-scan-logs.csv`. |
| `POST` | `/api/simulate-scan` | Simulates an RFID tap (`{ "room_id"?, "tag_uid"?, "unknown"? }`) for hardware-free demos. |

---

## Screenshots

Place UI screenshots in `docs/screenshots/`:

- `docs/screenshots/live-rooms.png` — Live 5-Room Dashboard & Scan Feed
- `docs/screenshots/equipment-locator.png` — Equipment Locator & Asset Detail Drawer
- `docs/screenshots/esp32-nodes.png` — ESP32 Node Telemetry & Per-Room Inventory
- `docs/screenshots/movement-logs.png` — Filterable Audit Logs & CSV Export
