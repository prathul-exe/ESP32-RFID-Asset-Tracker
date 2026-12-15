import json
import sqlite3
from datetime import datetime, timezone
import paho.mqtt.client as mqtt

BROKER_HOST = "127.0.0.1"
BROKER_PORT = 1883
TOPIC = "rfid/scans"
DB_FILE = "rfid_logs.db"


def init_db():
    conn = sqlite3.connect(DB_FILE)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS scans (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp TEXT NOT NULL,
            node_id TEXT NOT NULL,
            rfid_uid TEXT NOT NULL,
            rssi INTEGER
        )
    """)
    conn.commit()
    return conn


db_conn = init_db()


def on_connect(client, userdata, flags, reason_code, properties):
    if reason_code == 0:
        print(f"Connected to broker. Subscribing to '{TOPIC}'...")
        client.subscribe(TOPIC)
    else:
        print(f"Connection failed with code: {reason_code}")


def on_message(client, userdata, msg):
    try:
        payload = json.loads(msg.payload.decode("utf-8"))
        node_id = payload["node_id"]
        rfid_uid = payload["rfid_uid"]
        rssi = payload.get("rssi")
        timestamp = datetime.now(timezone.utc).isoformat()

        db_conn.execute(
            "INSERT INTO scans (timestamp, node_id, rfid_uid, rssi) VALUES (?, ?, ?, ?)",
            (timestamp, node_id, rfid_uid, rssi),
        )
        db_conn.commit()
        print(f"[{timestamp}] Node: {node_id} | UID: {rfid_uid} | RSSI: {rssi}")
    except (json.JSONDecodeError, KeyError) as err:
        print(f"Ignored malformed message: {msg.payload} ({err})")


client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
client.on_connect = on_connect
client.on_message = on_message

client.connect(BROKER_HOST, BROKER_PORT, keepalive=60)
client.loop_forever()