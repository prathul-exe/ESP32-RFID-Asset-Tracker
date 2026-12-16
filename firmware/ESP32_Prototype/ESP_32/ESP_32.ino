#include <WiFi.h>
#include <PubSubClient.h>
#include <SPI.h>
#include <MFRC522.h>
#include "config.h"   // Loads WIFI_SSID, WIFI_PASSWORD, MQTT_SERVER, MQTT_PORT, ROOM_ID

// MQTT Topics (shared across all ESP32 nodes)
const char* MQTT_SCAN_TOPIC      = "medtrack/scan";
const char* MQTT_HEARTBEAT_TOPIC = "medtrack/heartbeat";

#define SS_PIN  5    // SDA / SS connected to GPIO 5
#define RST_PIN 22   // RST connected to GPIO 22

const unsigned long HEARTBEAT_INTERVAL_MS = 15000;
unsigned long lastHeartbeatMs = 0;

MFRC522 mfrc522(SS_PIN, RST_PIN);
WiFiClient espClient;
PubSubClient mqttClient(espClient);

String getRC522Firmware() {
  byte v = mfrc522.PCD_ReadRegister(mfrc522.VersionReg);
  if (v == 0x92) return "v2.0 (0x92)";
  if (v == 0x91) return "v1.0 (0x91)";
  if (v == 0x88) return "clone (0x88)";
  char buf[8];
  snprintf(buf, sizeof(buf), "0x%02X", v);
  return String(buf);
}

void publishHeartbeat() {
  char payload[160];
  String ipStr = WiFi.localIP().toString();
  String fwStr = getRC522Firmware();

  snprintf(
    payload,
    sizeof(payload),
    "{\"room_id\":\"%s\",\"ip\":\"%s\",\"rssi\":%d,\"rc522_fw\":\"%s\"}",
    ROOM_ID,
    ipStr.c_str(),
    WiFi.RSSI(),
    fwStr.c_str()
  );

  if (mqttClient.publish(MQTT_HEARTBEAT_TOPIC, payload)) {
    Serial.print("Heartbeat sent: ");
    Serial.println(payload);
  } else {
    Serial.println("Heartbeat publish failed.");
  }
}

void setupWiFi() {
  delay(10);
  Serial.print("Connecting to Wi-Fi: ");
  Serial.println(WIFI_SSID);

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }

  Serial.println("\nWi-Fi connected!");
  Serial.print("ESP32 IP Address: ");
  Serial.println(WiFi.localIP());
}

void reconnectMQTT() {
  while (!mqttClient.connected()) {
    Serial.print("Connecting to MQTT broker...");

    String clientId = String(ROOM_ID) + "-" + String((uint32_t)ESP.getEfuseMac(), HEX);

    if (mqttClient.connect(clientId.c_str())) {
      Serial.println("connected!");
      publishHeartbeat();
      lastHeartbeatMs = millis();
    } else {
      Serial.print("failed (rc=");
      Serial.print(mqttClient.state());
      Serial.println("). Retrying in 2 seconds...");
      delay(2000);
    }
  }
}

void setup() {
  Serial.begin(115200);
  while (!Serial);

  SPI.begin();           // Init SPI bus (SCK=18, MISO=19, MOSI=23)
  mfrc522.PCD_Init();    // Init MFRC522 reader
  delay(50);

  Serial.println("\n--- MedTrack ESP32 + RC522 MQTT Scanner ---");
  mfrc522.PCD_DumpVersionToSerial();

  setupWiFi();
  mqttClient.setServer(MQTT_SERVER, MQTT_PORT);
  mqttClient.setBufferSize(256);

  Serial.println("Tap an RFID card, fob, or 13.56MHz sticker near the reader...\n");
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    setupWiFi();
  }
  if (!mqttClient.connected()) {
    reconnectMQTT();
  }
  mqttClient.loop();

  unsigned long now = millis();
  if (now - lastHeartbeatMs >= HEARTBEAT_INTERVAL_MS) {
    lastHeartbeatMs = now;
    publishHeartbeat();
  }

  if (!mfrc522.PICC_IsNewCardPresent()) {
    return;
  }

  if (!mfrc522.PICC_ReadCardSerial()) {
    return;
  }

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

  char payload[128];
  snprintf(
    payload,
    sizeof(payload),
    "{\"room_id\":\"%s\",\"tag_uid\":\"%s\",\"rssi\":%d}",
    ROOM_ID,
    uidStr.c_str(),
    WiFi.RSSI()
  );

  Serial.print("Publishing scan: ");
  Serial.println(payload);

  if (mqttClient.publish(MQTT_SCAN_TOPIC, payload)) {
    Serial.println("Sent to server.");
  } else {
    Serial.println("Publish failed.");
  }

  mfrc522.PICC_HaltA();
  mfrc522.PCD_StopCrypto1();

  delay(1000);
}