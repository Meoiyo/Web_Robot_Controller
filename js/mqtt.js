// js/mqtt.js
// Menangani koneksi MQTT, subscribe topic status, dan publish perintah gerak.
// Protokol HARUS sama persis dengan firmware ESP32 (mobile_robot_controller.ino):
//   - topic perintah : mf/<deviceId>/cmd    (browser -> publish, ESP32 -> subscribe)
//   - topic status   : mf/<deviceId>/status (ESP32 -> publish, browser -> subscribe)
//   - payload cmd    : { "cmd": "move", "dir": "F"|"B"|"L"|"R"|"S", "speed": 0-255 }
//   - payload status : teks balasan ESP32, atau JSON { "online": true|false } (Last Will)

/** @type {import("mqtt").MqttClient | null} */
let client = null;
let currentDeviceId = "";

export function topicCmd(id) {
  return `mf/${id}/cmd`;
}

export function topicStatus(id) {
  return `mf/${id}/status`;
}

export function connectMqtt(
  { host, port, deviceId, username, password },
  { onLog, onConnState, onDeviceState }
) {
  currentDeviceId = deviceId;
  onConnState("connecting");
  onDeviceState("Device: " + deviceId, null);

  const url = `wss://${host}:${port}/mqtt`;
  onLog(`Menghubungkan ke ${url} …`);

  try {
    client = mqtt.connect(url, {
      username,
      password,
      clientId: "web-controller-" + Math.random().toString(16).slice(2, 10),
      clean: true,
      reconnectPeriod: 4000,
      connectTimeout: 10000,
    });
  } catch (err) {
    onLog(`Gagal membuat koneksi: ${err.message}`, "error");
    onConnState("off");
    return false;
  }

  client.on("connect", () => {
    onConnState("on");
    onLog("Terhubung ke broker MQTT.", "info");
    client.subscribe(topicStatus(currentDeviceId), (err) => {
      if (err) {
        onLog(`Gagal subscribe topic status: ${err.message}`, "error");
      } else {
        onLog(`Subscribe topic: ${topicStatus(currentDeviceId)}`, "info");
      }
    });
  });

  client.on("reconnect", () => {
    onConnState("connecting");
    onLog("Mencoba menyambung ulang ke broker…", "info");
  });

  client.on("close", () => {
    onConnState("off");
  });

  client.on("error", (err) => {
    onLog(`Error koneksi: ${err.message}`, "error");
  });

  client.on("message", (topic, payload) => {
    const text = payload.toString();
    onLog(`[${topic}] ${text}`, "recv");

    if (topic === topicStatus(currentDeviceId)) {
      let online = null;
      try {
        const parsed = JSON.parse(text);
        if (typeof parsed.online === "boolean") online = parsed.online;
      } catch {
        // bukan JSON (mis. balasan teks "OK move: ..."), anggap device online
        online = true;
      }
      if (online !== null) {
        onDeviceState(`Device: ${currentDeviceId} (${online ? "online" : "offline"})`, online);
      }
    }
  });

  return true;
}

export function disconnectMqtt({ onLog, onConnState, onDeviceState }) {
  if (client) {
    client.end(true);
    client = null;
  }
  onConnState("off");
  onDeviceState("Device: —", null);
  onLog("Koneksi diputus.", "info");
}

export function sendMove(dir, speed, onLog) {
  if (!client || !client.connected) return;
  const payload = JSON.stringify({ cmd: "move", dir, speed: dir === "S" ? 0 : speed });
  client.publish(topicCmd(currentDeviceId), payload);
  onLog?.(`[${topicCmd(currentDeviceId)}] ${payload}`, "sent");
}
