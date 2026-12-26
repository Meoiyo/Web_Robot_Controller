// Controller Mobile Robot — klien MQTT murni di browser (tanpa server perantara).
// Protokol HARUS sama persis dengan firmware ESP32 (mobile_robot_controller.ino):
//   - topic perintah : mf/<deviceId>/cmd    (browser -> publish, ESP32 -> subscribe)
//   - topic status   : mf/<deviceId>/status (ESP32 -> publish, browser -> subscribe)
//   - payload cmd    : { "cmd": "move", "dir": "F"|"B"|"L"|"R"|"S", "speed": 0-255 }
//   - payload status : teks balasan ESP32, atau JSON { "online": true|false } (Last Will)

const STORAGE_KEY = "mf-controller-broker-config";
const HOLD_REPEAT_MS = 150; // kirim ulang perintah "move" selagi tombol ditahan

/** @type {import("mqtt").MqttClient | null} */
let client = null;
let deviceId = "";
let holdInterval = null;
let activeDir = null;
let activeKey = null; // untuk mencegah keydown berulang dari auto-repeat OS

const el = {
  form: document.getElementById("connectForm"),
  host: document.getElementById("brokerHost"),
  port: document.getElementById("brokerPort"),
  deviceId: document.getElementById("deviceId"),
  username: document.getElementById("mqttUsername"),
  password: document.getElementById("mqttPassword"),
  remember: document.getElementById("rememberMe"),
  savePassword: document.getElementById("savePassword"),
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
  while (el.logBox.childElementCount > 200) el.logBox.firstChild.remove();
  el.logBox.scrollTop = el.logBox.scrollHeight;
}

el.clearLogBtn.addEventListener("click", () => {
  el.logBox.innerHTML = "";
});

let demo = false;
let analogSpeed = null; // diisi selagi joystick dipakai
let holdStart = 0;
let rampPwm = null; // PWM saat ini selama akselerasi
let rampTime = 0;
const DIR_LABEL = { F: "Maju", B: "Mundur", L: "Kiri", R: "Kanan" };

const buzz = () => document.getElementById("vibrate").checked && navigator.vibrate?.(15); // tidak didukung iPhone

const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
let calmMotion = reduced;

// Init: dijalankan setelah semua file JS termuat
document.addEventListener("DOMContentLoaded", () => {
  loadSavedConfig();
  setFormEnabled(true);
  log("Halaman siap. Isi data broker lalu klik \"Hubungkan\".", "info");
});
