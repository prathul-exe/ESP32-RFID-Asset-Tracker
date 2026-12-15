# MedTrack RFID — 5-Room Medical Equipment Tracker

A real-time, 5-room hospital medical equipment tracking system powered by **5× ESP32 + RC522 (13.56 MHz) RFID reader nodes**, **Mosquitto MQTT**, a **Python MQTT Bridge**, a **Node.js + Express + Server-Sent Events (SSE)** backend, and a clinical web dashboard.

---

## System Architecture

```mermaid
flowchart LR
  subgraph Hardware["5× Hospital Rooms (ESP32 + RC522)"]
    N1["ROOM_1: ICU Ward"]
    N2["ROOM_2: Emergency (ER)"]
    N3["ROOM_3: Operating Theater"]
    N4["ROOM_4: General Ward"]
    N5["ROOM_5: Biomedical Storage"]
  end

  subgraph Broker["Mosquitto MQTT Broker (Port 1883)"]
    M["medtrack/scan & medtrack/heartbeat"]
  end

  subgraph Bridge["Python MQTT Bridge (mqtt_server/)"]
    PY["mqtt_server.py (paho-mqtt v2)"]
  end

  subgraph Backend["Node.js + Express Server (Port 5000)"]
    API["REST API (/api/scan, /api/heartbeat, CRUD)"]
    DB[("data/db.json")]
    SSE["SSE Stream (/api/events)"]
  end

  subgraph Frontend["Web Dashboard (public/)"]
    UI["Live Rooms • Locator • Nodes • Logs • Settings"]
  end

  N1 & N2 & N3 & N4 & N5 -->|"MQTT Publish"| M
  M -->|"MQTT Subscribe"| PY
  PY -->|"HTTP POST /api/scan & /api/heartbeat"| API
  API <-->|"Safe JSON Read/Write"| DB
  API -->|"Real-Time SSE Push"| SSE
  SSE --> UI
```

---

## Key Features

- **5-Room Live Tracking (`ROOM_1` – `ROOM_5`):** Monitor ICU Ward, Emergency (ER), Operating Theater, General Ward, and Biomedical Storage in real time.
- **End-to-End MQTT → SSE Pipeline:** Physical RFID taps on ESP32 + RC522 publish to Mosquitto (`medtrack/scan`), are bridged by `mqtt_server.py` to Express, and update all connected browsers within 2 seconds without page refresh.
- **Unregistered Tag Detection:** Unknown RFID taps trigger an amber alert in the Live Scan Feed with a **1-click "Register Tag"** workflow.
- **Scan-from-Reader Registration Mode:** Click **Scan from ESP32** in the Register Equipment modal and tap a tag on any physical reader to auto-fill the UID.
- **ESP32 Node Telemetry & Offline Detection:** Tracks IP address, Wi-Fi RSSI, and 30-second heartbeats (`medtrack/heartbeat`), automatically flagging nodes offline if silent for > 2 minutes.
- **Filterable Audit Logs & CSV Export:** Filter scan events by room, event type, or search query and download a CSV report.
- **Hardware-Free Demo Mode:** Built-in **Simulate RFID Tap** control and `POST /api/simulate-scan` endpoint for testing without physical hardware.

---

## Bill of Materials & ESP32 Wiring

| RC522 Pin | ESP32 GPIO | Notes |
| --- | --- | --- |
| `SDA (SS)` | `GPIO 5` | SPI Chip Select |
| `SCK` | `GPIO 18` | VSPI Clock |
| `MOSI` | `GPIO 23` | VSPI MOSI |
| `MISO` | `GPIO 19` | VSPI MISO |
| `RST` | `GPIO 22` | Reset |
| `3.3V` | `3V3` | **Strictly 3.3V — do NOT use 5V** |
| `GND` | `GND` | Ground |

---

## Setup & Run Guide (Mosquitto Laptop)

### Step 1: Ensure Mosquitto is Running on Port 1883

Start Eclipse Mosquitto on your laptop. For local LAN testing with ESP32 nodes, ensure your `mosquitto.conf` includes:

```conf
listener 1883
allow_anonymous true
```

### Step 2: Start the MedTrack Web Backend

```bash
cp .env.example .env
npm install
npm start
```

The web dashboard will be available at `http://localhost:5000`. On first run, `data/db.json` is automatically seeded with 5 rooms, 5 nodes, 24 medical assets, and sample scan logs.

### Step 3: Start the Python MQTT Bridge

```bash
pip install -r mqtt_server/requirements.txt
python mqtt_server/mqtt_server.py
```

### Step 4: Flash the 5 ESP32 + RC522 Boards

1. In Arduino IDE Library Manager, install **MFRC522** (by GithubCommunity) and **PubSubClient** (by Nick O'Leary).
2. Open `firmware/esp32_rfid_mqtt/esp32_rfid_mqtt.ino`.
3. Copy `firmware/esp32_rfid_mqtt/config.example.h` to `firmware/esp32_rfid_mqtt/config.h`.
4. Edit `config.h` with your 2.4 GHz Wi-Fi credentials, your laptop's LAN IPv4 address (`MQTT_BROKER_IP`), and set `ROOM_ID` (`"ROOM_1"` through `"ROOM_5"`) for each board before flashing.

---

## Unified Data & API Contract

| Channel / Endpoint | Direction | Payload Schema |
| --- | --- | --- |
| `MQTT medtrack/scan` | ESP32 → Mosquitto → Python | `{"room_id": "ROOM_1", "tag_uid": "A3:4F:12:9B"}` |
| `MQTT medtrack/heartbeat` | ESP32 → Mosquitto → Python | `{"room_id": "ROOM_1", "ip": "192.168.1.101", "rssi": -58}` |
| `POST /api/scan` | Python → Web Backend | `{"room_id": "ROOM_1", "tag_uid": "A3:4F:12:9B", "source": "mqtt"}` |
| `POST /api/heartbeat` | Python → Web Backend | `{"room_id": "ROOM_1", "ip": "192.168.1.101", "rssi": -58}` |
| `GET /api/events` (SSE) | Web Backend → Browser UI | Pushes `scan`, `unregistered_tag`, `heartbeat`, `equipment_updated`, `room_updated` |
