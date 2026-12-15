/*
 * MedTrack RFID — ESP32 + RC522 (13.56 MHz) MQTT Room Reader Node
 *
 * Verified RC522 Wiring (ESP32 VSPI):
 *   RC522 SDA (SS) -> GPIO 5
 *   RC522 SCK      -> GPIO 18
 *   RC522 MOSI     -> GPIO 23
 *   RC522 MISO     -> GPIO 19
 *   RC522 RST      -> GPIO 22
 *   RC522 3.3V     -> 3V3  (DO NOT connect to 5V)
 *   RC522 GND      -> GND
 *
 * Libraries Required (Arduino Library Manager):
 *   - MFRC522 (by GithubCommunity)
 *   - PubSubClient (by Nick O'Leary)
 */

#include <SPI.h>
#include <MFRC522.h>
#include <WiFi.h>
#include <PubSubClient.h>
#include "config.h"

#define SS_PIN  5    // SDA / SS connected to GPIO 5
#define RST_PIN 22   // RST connected to GPIO 22

constexpr unsigned long DEBOUNCE_MS           = 2000;   // 2-second tag debounce
constexpr unsigned long HEARTBEAT_INTERVAL_MS = 30000;  // 30-second heartbeat
constexpr unsigned long RECONNECT_RETRY_MS    = 5000;   // 5-second non-blocking retry

MFRC522 mfrc522(SS_PIN, RST_PIN);
WiFiClient wifiClient;
PubSubClient mqttClient(wifiClient);

String lastTagUid = "";
unsigned long lastScanTime = 0;
unsigned long lastHeartbeatTime = 0;
unsigned long lastMqttReconnectAttempt = 0;

void connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) return;

  Serial.print("[WiFi] Connecting to ");
  Serial.println(WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  unsigned long startAttempt = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startAttempt < 15000) {
    delay(300);
    Serial.print(".");
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("[WiFi] Connected! IP: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("[WiFi] Connection failed. Will retry in loop.");
  }
}

void publishHeartbeat() {
  if (!mqttClient.connected()) return;

  String payload = "{\"room_id\":\"" + String(ROOM_ID) +
                   "\",\"ip\":\"" + WiFi.localIP().toString() +
                   "\",\"rssi\":" + String(WiFi.RSSI()) + "}";

  bool ok = mqttClient.publish(MQTT_HEARTBEAT_TOPIC, payload.c_str());
  Serial.print("[MQTT HEARTBEAT] ");
  Serial.print(payload);
  Serial.println(ok ? " -> Published OK" : " -> Publish FAILED");
}

bool ensureMqttConnected() {
  if (mqttClient.connected()) return true;
  if (WiFi.status() != WL_CONNECTED) return false;

  unsigned long now = millis();
  if (now - lastMqttReconnectAttempt < RECONNECT_RETRY_MS) {
    return false;
  }
  lastMqttReconnectAttempt = now;

  String clientId = "medtrack-" + String(ROOM_ID) + "-" + String((uint32_t)ESP.getEfuseMac(), HEX);
  Serial.print("[MQTT] Connecting to ");
  Serial.print(MQTT_BROKER_IP);
  Serial.print(":");
  Serial.print(MQTT_BROKER_PORT);
  Serial.print(" as ");
  Serial.print(clientId);
  Serial.print(" ... ");

  if (mqttClient.connect(clientId.c_str())) {
    Serial.println("Connected!");
    publishHeartbeat();
    lastHeartbeatTime = millis();
    return true;
  } else {
    Serial.print("Failed (rc=");
    Serial.print(mqttClient.state());
    Serial.println("). Retrying in 5s.");
    return false;
  }
}

String readFormattedUid() {
  // Format UID as colon-separated uppercase hex (e.g., A3:4F:12:9B)
  String uidStr = "";
  for (byte i = 0; i < mfrc522.uid.size; i++) {
    if (mfrc522.uid.uidByte[i] < 0x10) {
      uidStr += "0";
    }
    uidStr += String(mfrc522.uid.uidByte[i], HEX);
    if (i < mfrc522.uid.size - 1) {
      uidStr += ":";
    }
  }
  uidStr.toUpperCase();
  return uidStr;
}

void publishScan(const String &uidStr) {
  String payload = "{\"room_id\":\"" + String(ROOM_ID) +
                   "\",\"tag_uid\":\"" + uidStr + "\"}";

  if (!mqttClient.connected()) {
    Serial.print("[MQTT SCAN] Skipped (MQTT disconnected): ");
    Serial.println(payload);
    return;
  }

  bool ok = mqttClient.publish(MQTT_SCAN_TOPIC, payload.c_str());
  Serial.print("[MQTT SCAN] ");
  Serial.print(payload);
  Serial.println(ok ? " -> Published OK" : " -> Publish FAILED");
}

void setup() {
  Serial.begin(115200);
  delay(200);

  SPI.begin();           // Init SPI bus (SCK=18, MISO=19, MOSI=23)
  mfrc522.PCD_Init();    // Init MFRC522 reader
  delay(50);

  Serial.println("\n--- MedTrack ESP32 + RC522 MQTT Node ---");
  Serial.print("Room ID: ");
  Serial.println(ROOM_ID);
  mfrc522.PCD_DumpVersionToSerial();

  connectWiFi();
  mqttClient.setServer(MQTT_BROKER_IP, MQTT_BROKER_PORT);
  ensureMqttConnected();

  Serial.println("Ready. Tap an RFID tag near the RC522 reader...\n");
}

void loop() {
  unsigned long now = millis();

  if (WiFi.status() != WL_CONNECTED) {
    connectWiFi();
  }

  if (ensureMqttConnected()) {
    mqttClient.loop();
  }

  // Non-blocking 30-second heartbeat
  if (now - lastHeartbeatTime >= HEARTBEAT_INTERVAL_MS) {
    lastHeartbeatTime = now;
    publishHeartbeat();
  }

  // Check if a new tag is present
  if (!mfrc522.PICC_IsNewCardPresent()) {
    return;
  }

  // Read the tag's serial UID
  if (!mfrc522.PICC_ReadCardSerial()) {
    return;
  }

  String uidStr = readFormattedUid();

  // 2-second debounce for repeated reads of the same tag at the same reader
  if (uidStr != lastTagUid || (now - lastScanTime >= DEBOUNCE_MS)) {
    lastTagUid = uidStr;
    lastScanTime = now;
    Serial.print("Tag Detected! UID: ");
    Serial.println(uidStr);
    publishScan(uidStr);
  }

  // Halt PICC and stop encryption so the next scan works cleanly
  mfrc522.PICC_HaltA();
  mfrc522.PCD_StopCrypto1();
}
