// js/app.js
// Entry point utama: mengumpulkan elemen DOM, fungsi log, badge UI,
// dan menghubungkan modul settings, mqtt, controller, serta racing.

import { loadSavedConfig, persistConfig, setFormEnabled } from "./settings.js";
import { connectMqtt, disconnectMqtt, sendMove } from "./mqtt.js";
import { createController } from "./controller.js";
import { initRacingMode } from "./racing.js";

const el = {
  form: document.getElementById("connectForm"),
  host: document.getElementById("brokerHost"),
  port: document.getElementById("brokerPort"),
  deviceId: document.getElementById("deviceId"),
  username: document.getElementById("mqttUsername"),
  password: document.getElementById("mqttPassword"),
  remember: document.getElementById("rememberMe"),
  connectBtn: document.getElementById("connectBtn"),
  disconnectBtn: document.getElementById("disconnectBtn"),
  connBadge: document.getElementById("connBadge"),
  deviceBadge: document.getElementById("deviceBadge"),
  speedRange: document.getElementById("speedRange"),
  speedValue: document.getElementById("speedValue"),
  dpad: document.getElementById("dpad"),
  logBox: document.getElementById("logBox"),
  clearLogBtn: document.getElementById("clearLogBtn"),
};

// ---------------------------------------------------------------------
// Log panel
// ---------------------------------------------------------------------

function log(message, kind = "info") {
  const time = new Date().toLocaleTimeString("id-ID", { hour12: false });
  const line = document.createElement("span");
  line.className = `log-line log-${kind}`;
  line.textContent = `[${time}] ${message}`;
  el.logBox.appendChild(line);
  el.logBox.scrollTop = el.logBox.scrollHeight;
}

el.clearLogBtn.addEventListener("click", () => {
  el.logBox.innerHTML = "";
});

// ---------------------------------------------------------------------
// Status UI
// ---------------------------------------------------------------------

function setConnBadge(state) {
  el.connBadge.className = `badge badge-${state === "on" ? "on" : state === "connecting" ? "connecting" : "off"}`;
  el.connBadge.textContent =
    state === "on" ? "● Terhubung" : state === "connecting" ? "● Menghubungkan…" : "● Terputus";
}

function setDeviceBadge(text, online) {
  el.deviceBadge.textContent = text;
  el.deviceBadge.className = `badge ${online === true ? "badge-on" : online === false ? "badge-off" : "badge-neutral"}`;
}

// ---------------------------------------------------------------------
// Inisialisasi Controller & Racing Mode
// ---------------------------------------------------------------------

const controller = createController(el, {
  onSendMove: (dir, speed) => sendMove(dir, speed, log),
});

initRacingMode(el, {
  onSendMove: (dir, speed) => sendMove(dir, speed, log),
  onLog: log,
});

// ---------------------------------------------------------------------
// Event Form Koneksi MQTT
// ---------------------------------------------------------------------

el.form.addEventListener("submit", (event) => {
  event.preventDefault();

  const host = el.host.value.trim();
  const port = el.port.value.trim();
  const deviceId = el.deviceId.value.trim();
  const username = el.username.value.trim();
  const password = el.password.value;

  if (!host || !port || !deviceId || !username || !password) {
    log("Lengkapi dulu semua kolom koneksi sebelum menghubungkan.", "error");
    return;
  }

  persistConfig(el);
  setFormEnabled(el, false);

  const started = connectMqtt(
    { host, port, deviceId, username, password },
    {
      onLog: log,
      onConnState: setConnBadge,
      onDeviceState: setDeviceBadge,
    }
  );

  if (!started) {
    setFormEnabled(el, true);
  }
});

el.disconnectBtn.addEventListener("click", () => {
  controller.stopHold();
  disconnectMqtt({
    onLog: log,
    onConnState: setConnBadge,
    onDeviceState: setDeviceBadge,
  });
  setFormEnabled(el, true);
});

// ---------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------

loadSavedConfig(el);
setFormEnabled(el, true);
log('Halaman siap. Isi data broker lalu klik "Hubungkan".', "info");
