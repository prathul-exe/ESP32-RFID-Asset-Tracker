import json
import os
import re
import signal
import sys
from datetime import datetime, timezone
from pathlib import Path

import paho.mqtt.client as mqtt
import requests
from dotenv import load_dotenv

# Load .env from repository root (if present) or current working directory
ROOT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(ROOT_DIR / ".env")
load_dotenv()

MQTT_BROKER_HOST = os.getenv("MQTT_BROKER_HOST", "localhost")
MQTT_BROKER_PORT = int(os.getenv("MQTT_BROKER_PORT", "1883"))
MQTT_SCAN_TOPIC = os.getenv("MQTT_SCAN_TOPIC", "medtrack/scan")
MQTT_HEARTBEAT_TOPIC = os.getenv("MQTT_HEARTBEAT_TOPIC", "medtrack/heartbeat")
DEFAULT_ROOM_ID = os.getenv("DEFAULT_ROOM_ID", "ROOM_1").strip().upper()
BACKEND_BASE_URL = os.getenv("BACKEND_BASE_URL", "http://localhost:5000").rstrip("/")

HTTP_TIMEOUT_SEC = 3
ROOM_PATTERN = re.compile(r"\b(ROOM_[1-5])\b", re.IGNORECASE)

http_session = requests.Session()


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def extract_room_from_topic(topic: str) -> str:
    match = ROOM_PATTERN.search(topic or "")
    if match:
        return match.group(1).upper()
    return DEFAULT_ROOM_ID


def normalize_uid(raw_uid: str) -> str:
    return str(raw_uid or "").strip().upper()


def topic_matches(topic: str, pattern: str) -> bool:
    if pattern == topic:
        return True
    if "#" in pattern or "+" in pattern:
        return mqtt.topic_matches_sub(pattern, topic)
    return False


def post_to_backend(endpoint: str, body: dict) -> None:
    url = f"{BACKEND_BASE_URL}{endpoint}"
    try:
        resp = http_session.post(url, json=body, timeout=HTTP_TIMEOUT_SEC)
        print(f"[{utc_now()}] POST {endpoint} -> HTTP {resp.status_code} | {resp.text[:160]}")
    except requests.RequestException as err:
        print(f"[{utc_now()}] ERROR POST {endpoint} failed (backend unreachable?): {err}")


def handle_scan_message(topic: str, raw_payload: str) -> None:
    room_id = None
    tag_uid = None
    rssi = None

    try:
        data = json.loads(raw_payload)
        if isinstance(data, dict):
            room_id = data.get("room_id") or data.get("room") or data.get("node_id")
            tag_uid = data.get("tag_uid") or data.get("uid") or data.get("rfid_uid")
            rssi = data.get("rssi")
        elif isinstance(data, str):
            tag_uid = data
    except json.JSONDecodeError:
        # Fallback for raw plain-text UID strings
        tag_uid = raw_payload

    tag_uid = normalize_uid(tag_uid)
    if not tag_uid:
        print(f"[{utc_now()}] WARN Ignored empty scan payload on '{topic}': {raw_payload!r}")
        return

    room_id = str(room_id).strip().upper() if room_id else extract_room_from_topic(topic)

    body = {
        "room_id": room_id,
        "tag_uid": tag_uid,
        "source": "mqtt",
    }
    if isinstance(rssi, (int, float)):
        body["rssi"] = int(rssi)

    print(f"[{utc_now()}] MQTT SCAN topic={topic} room={room_id} uid={tag_uid}")
    post_to_backend("/api/scan", body)


def handle_heartbeat_message(topic: str, raw_payload: str) -> None:
    try:
        data = json.loads(raw_payload)
        if not isinstance(data, dict):
            raise ValueError("Heartbeat payload must be a JSON object")
    except (json.JSONDecodeError, ValueError) as err:
        print(f"[{utc_now()}] WARN Ignored malformed heartbeat on '{topic}': {raw_payload!r} ({err})")
        return

    room_id = data.get("room_id") or data.get("room") or data.get("node_id") or extract_room_from_topic(topic)
    body = {
        "room_id": str(room_id).strip().upper(),
    }
    if data.get("ip"):
        body["ip"] = str(data["ip"]).strip()
    if isinstance(data.get("rssi"), (int, float)):
        body["rssi"] = int(data["rssi"])
    if data.get("rc522_fw"):
        body["rc522_fw"] = str(data["rc522_fw"]).strip()

    print(f"[{utc_now()}] MQTT HEARTBEAT topic={topic} room={body['room_id']} ip={body.get('ip')} rssi={body.get('rssi')}")
    post_to_backend("/api/heartbeat", body)


def on_connect(client, userdata, flags, reason_code, properties):
    if reason_code == 0:
        print(f"[{utc_now()}] Connected to Mosquitto at {MQTT_BROKER_HOST}:{MQTT_BROKER_PORT}")
        client.subscribe(MQTT_SCAN_TOPIC)
        client.subscribe(MQTT_HEARTBEAT_TOPIC)
        print(f"[{utc_now()}] Subscribed to '{MQTT_SCAN_TOPIC}' and '{MQTT_HEARTBEAT_TOPIC}'")
    else:
        print(f"[{utc_now()}] MQTT connection failed with reason_code={reason_code}")


def on_disconnect(client, userdata, disconnect_flags, reason_code, properties):
    print(f"[{utc_now()}] Disconnected from Mosquitto (reason_code={reason_code}). Reconnecting...")


def on_message(client, userdata, msg):
    raw_payload = msg.payload.decode("utf-8", errors="replace").strip()
    topic = msg.topic

    if topic_matches(topic, MQTT_HEARTBEAT_TOPIC) or "heartbeat" in topic.lower():
        handle_heartbeat_message(topic, raw_payload)
    else:
        handle_scan_message(topic, raw_payload)


def main():
    print(f"[{utc_now()}] Starting MedTrack Python MQTT Bridge...")
    print(f"[{utc_now()}] Backend target: {BACKEND_BASE_URL}")

    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
    client.on_connect = on_connect
    client.on_disconnect = on_disconnect
    client.on_message = on_message
    client.reconnect_delay_set(min_delay=1, max_delay=15)

    def shutdown_handler(signum, frame):
        print(f"\n[{utc_now()}] Shutting down MQTT bridge...")
        client.disconnect()
        sys.exit(0)

    signal.signal(signal.SIGINT, shutdown_handler)
    signal.signal(signal.SIGTERM, shutdown_handler)

    try:
        client.connect(MQTT_BROKER_HOST, MQTT_BROKER_PORT, keepalive=60)
    except OSError as err:
        print(f"[{utc_now()}] Could not connect to Mosquitto at {MQTT_BROKER_HOST}:{MQTT_BROKER_PORT}: {err}")
        sys.exit(1)

    client.loop_forever()


if __name__ == "__main__":
    main()
