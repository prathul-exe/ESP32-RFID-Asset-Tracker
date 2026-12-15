#ifndef CONFIG_H
#define CONFIG_H

// ============================================================================
// MedTrack RFID — ESP32 Node Configuration Template
// Copy this file to `config.h` in the same folder before flashing.
// `config.h` is ignored by .gitignore so Wi-Fi credentials stay private.
// ============================================================================

// Wi-Fi Credentials (2.4 GHz)
#define WIFI_SSID       "YOUR_WIFI_SSID"
#define WIFI_PASSWORD   "YOUR_WIFI_PASSWORD"

// MedTrack Backend Server URL (no trailing slash)
// Example: "http://192.168.1.50:5000"
#define SERVER_BASE_URL "http://192.168.1.50:5000"

// Unique Room ID for this ESP32 node:
// Use one of: "ROOM_1", "ROOM_2", "ROOM_3", "ROOM_4", "ROOM_5"
#define ROOM_ID         "ROOM_1"

#endif
