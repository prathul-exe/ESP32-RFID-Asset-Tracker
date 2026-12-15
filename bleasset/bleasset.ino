#include <SPI.h>
#include <MFRC522.h>

#define SS_PIN  5    // SDA / SS connected to GPIO 5
#define RST_PIN 22   // RST connected to GPIO 22

MFRC522 mfrc522(SS_PIN, RST_PIN);

void setup() {
  Serial.begin(115200);
  while (!Serial);

  SPI.begin();           // Init SPI bus (SCK=18, MISO=19, MOSI=23)
  mfrc522.PCD_Init();    // Init MFRC522 reader
  delay(50);

  // Print reader firmware version to confirm SPI wiring works
  Serial.println("\n--- ESP32 + RC522 RFID Reader Test ---");
  mfrc522.PCD_DumpVersionToSerial();
  Serial.println("Tap an RFID card, fob, or 13.56MHz sticker near the reader...\n");
}

void loop() {
  // Check if a new tag is present
  if (!mfrc522.PICC_IsNewCardPresent()) {
    return;
  }

  // Read the tag's serial UID
  if (!mfrc522.PICC_ReadCardSerial()) {
    return;
  }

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

  Serial.print("Tag Detected! UID: ");
  Serial.println(uidStr);

  // Halt PICC and stop encryption so the next scan works cleanly
  mfrc522.PICC_HaltA();
  mfrc522.PCD_StopCrypto1();

  delay(1000); // Simple debounce delay for testing
}