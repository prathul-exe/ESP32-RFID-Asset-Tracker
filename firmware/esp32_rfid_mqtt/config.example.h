#ifndef CONFIG_H
#define CONFIG_H

// ============================================================================
// MedTrack RFID — ESP32 + RC522 + MQTT Node Configuration Template
// Copy this file to `config.h` in the same folder before flashing.
// `config.h` is excluded by .gitignore so Wi-Fi credentials stay private.
// ============================================================================

// Wi-Fi Credentials (2.4 GHz)
#define WIFI_SSID        "YOUR_WIFI_SSID"
#define WIFI_PASSWORD    "YOUR_WIFI_PASSWORD"

// Mosquitto MQTT Broker (IPv4 address of the laptop running Mosquitto)
#define MQTT_BROKER_IP   "192.168.1.50"
#define MQTT_BROKER_PORT 1883

// MQTT Topics (must match mqtt_server/.env)
#define MQTT_SCAN_TOPIC       "medtrack/scan"
#define MQTT_HEARTBEAT_TOPIC  "medtrack/heartbeat"

// Unique Room ID for this ESP32 node:
// Set to one of: "ROOM_1", "ROOM_2", "ROOM_3", "ROOM_4", "ROOM_5"
#define ROOM_ID          "ROOM_1"

#endif
