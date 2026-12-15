/*
 * MedTrack RFID — ESP32 + RC522 (13.56 MHz) Room Reader Node
 *
 * Hardware Wiring (ESP32 VSPI -> RC522):
 *   RC522 SDA (SS) -> GPIO 5
 *   RC522 SCK      -> GPIO 18
 *   RC522 MOSI     -> GPIO 23
 *   RC522 MISO     -> GPIO 19
 *   RC522 RST      -> GPIO 22
 *   RC522 3.3V     -> 3V3  (DO NOT connect to 5V)
 *   RC522 GND      -> GND
 */

#include <SPI.h>
#include <MFRC522.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include "config.h"

// Standard ESP32 VSPI Pins for RC522
constexpr uint8_t SS_PIN  = 5;
constexpr uint8_t RST_PIN = 22;

// Timing constants
constexpr unsigned long DEBOUNCE_MS           = 2000;   // 2-second tag debounce
constexpr unsigned long HEARTBEAT_INTERVAL_MS = 30000;  // 30-second heartbeat

MFRC522 mfrc522(SS_PIN, RST_PIN);

String lastTagUid = "";
unsigned long lastScanTime = 0;
unsigned long lastHeartbeatTime = 0;
String rc522FirmwareHex = "0x00";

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

String checkRC522Firmware() {
  byte v = mfrc522.PCD_ReadRegister(mfrc522.VersionReg);
  char buf[8];
  snprintf(buf, sizeof(buf), "0x%02X", v);
  String fw = String(buf);

  Serial.print("[RC522] Firmware Version: ");
  Serial.print(fw);
  if (v == 0x91) Serial.println(" (v1.0)");
  else if (v == 0x92) Serial.println(" (v2.0)");
  else if (v == 0x00 || v == 0xFF) Serial.println(" (WARNING: Communication failure — check wiring!)");
  else Serial.println(" (Clone / Unknown)");

  return fw;
}

String formatUid(MFRC522::Uid *uid) {
  String out = "";
  for (byte i = 0; i < uid->size; i++) {
    if (uid->uidByte[i] < 0x10) out += "0";
    out += String(uid->uidByte[i], HEX);
    if (i < uid->size - 1) out += ":";
  }
  out.toUpperCase();
  return out;
}

void postScan(const String &tagUid) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("[HTTP] Skipping scan POST: Wi-Fi disconnected.");
    return;
  }

  HTTPClient http;
  String url = String(SERVER_BASE_URL) + "/api/scan";
  http.begin(url);
  http.addHeader("Content-Type", "application/json");
  http.setTimeout(4000);

  String payload = "{\"room_id\":\"" + String(ROOM_ID) + "\",\"tag_uid\":\"" + tagUid + "\"}";
  int code = http.POST(payload);

  Serial.print("[SCAN] ");
  Serial.print(tagUid);
  Serial.print(" -> HTTP ");
  Serial.println(code);

  http.end();
}

void postHeartbeat() {
  if (WiFi.status() != WL_CONNECTED) return;

  HTTPClient http;
  String url = String(SERVER_BASE_URL) + "/api/heartbeat";
  http.begin(url);
  http.addHeader("Content-Type", "application/json");
  http.setTimeout(4000);

  String ipStr = WiFi.localIP().toString();
  long rssi = WiFi.RSSI();
  String payload = "{\"room_id\":\"" + String(ROOM_ID) +
                   "\",\"ip\":\"" + ipStr +
                   "\",\"rssi\":" + String(rssi) +
                   ",\"rc522_fw\":\"" + rc522FirmwareHex + "\"}";

  int code = http.POST(payload);
  Serial.print("[HEARTBEAT] ");
  Serial.print(ROOM_ID);
  Serial.print(" (RSSI ");
  Serial.print(rssi);
  Serial.print(" dBm) -> HTTP ");
  Serial.println(code);

  http.end();
}

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\n=== MedTrack RFID ESP32 Node Starting ===");
  Serial.print("[NODE] Room ID: ");
  Serial.println(ROOM_ID);

  // Initialize SPI on standard ESP32 VSPI pins (SCK=18, MISO=19, MOSI=23, SS=5)
  SPI.begin(18, 19, 23, SS_PIN);
  mfrc522.PCD_Init();
  delay(50);

  rc522FirmwareHex = checkRC522Firmware();
  connectWiFi();

  // Send initial heartbeat immediately on boot
  postHeartbeat();
  lastHeartbeatTime = millis();
}

void loop() {
  unsigned long now = millis();

  // Maintain Wi-Fi connection
  if (WiFi.status() != WL_CONNECTED) {
    connectWiFi();
  }

  // Non-blocking 30-second heartbeat
  if (now - lastHeartbeatTime >= HEARTBEAT_INTERVAL_MS) {
    lastHeartbeatTime = now;
    postHeartbeat();
  }

  // Poll for new RFID tag
  if (!mfrc522.PICC_IsNewCardPresent()) {
    return;
  }
  if (!mfrc522.PICC_ReadCardSerial()) {
    return;
  }

  String uid = formatUid(&mfrc522.uid);

  // 2-second debounce for the same tag
  if (uid != lastTagUid || (now - lastScanTime >= DEBOUNCE_MS)) {
    lastTagUid = uid;
    lastScanTime = now;
    postScan(uid);
  }

  mfrc522.PICC_HaltA();
  mfrc522.PCD_StopCrypto1();
}
