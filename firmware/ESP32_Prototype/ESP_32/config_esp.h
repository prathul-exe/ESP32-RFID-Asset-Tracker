#ifndef CONFIG_H
#define CONFIG_H

// --- Wi-Fi Credentials ---
static const char* WIFI_SSID     = "WIFI_NAME";
static const char* WIFI_PASSWORD = "PASSWORD";

// --- Server / MQTT Broker Settings ---
static const char* MQTT_SERVER   = "IP";   // Laptop local IP or server hostname
static const int   MQTT_PORT     = 1883;

// --- Scanner Location ---
static const char* ROOM_ID       = "ROOM_1";         // Use ROOM_1 through ROOM_5 per ESP32

#endif