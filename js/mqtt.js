// Koneksi broker, status, kirim perintah, mode demo

// ---------------------------------------------------------------------
// Status UI
// ---------------------------------------------------------------------

function setConnBadge(state) {
  // state: "off" | "connecting" | "on"
  el.connBadge.className = `badge badge-${state === "on" ? "on" : state === "connecting" ? "connecting" : "off"}`;
  el.connBadge.textContent =
    state === "on" ? "● Terhubung" : state === "connecting" ? "● Menghubungkan…" : "● Terputus";
}

function setDeviceBadge(text, online) {
  el.deviceBadge.textContent = text;
  el.deviceBadge.className = `badge ${online === true ? "badge-on" : online === false ? "badge-off" : "badge-neutral"}`;
}

function setFormEnabled(enabled) {
  [el.host, el.port, el.deviceId, el.username, el.password, el.remember].forEach((input) => {
    input.disabled = !enabled;
  });
  el.connectBtn.disabled = !enabled;
  el.disconnectBtn.disabled = enabled;
}

// ---------------------------------------------------------------------
// Koneksi MQTT
// ---------------------------------------------------------------------

function topicCmd(id) {
  return `mf/${id}/cmd`;
}
function topicStatus(id) {
  return `mf/${id}/status`;
}

el.form.addEventListener("submit", (event) => {
  event.preventDefault();
  connect();
});

el.disconnectBtn.addEventListener("click", () => disconnect());

function connect() {
  demo = false;
  const host = el.host.value.trim();
  const port = el.port.value.trim();
  const username = el.username.value.trim();
  const password = el.password.value;
  deviceId = el.deviceId.value.trim();

  if (!host || !port || !deviceId || !username || !password) {
    log("Lengkapi dulu semua kolom koneksi sebelum menghubungkan.", "error");
    return;
  }

  persistConfig();
  setConnBadge("connecting");
  setFormEnabled(false);
  setDeviceBadge("Device: " + deviceId, null);

  const url = `wss://${host}:${port}/mqtt`;
  log(`Menghubungkan ke ${url} …`);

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
    log(`Gagal membuat koneksi: ${err.message}`, "error");
    setConnBadge("off");
    setFormEnabled(true);
    return;
  }

  client.on("connect", () => {
    setConnBadge("on");
    log("Terhubung ke broker MQTT.", "info");
    client.subscribe(topicStatus(deviceId), (err) => {
      if (err) {
        log(`Gagal subscribe topic status: ${err.message}`, "error");
      } else {
        log(`Subscribe topic: ${topicStatus(deviceId)}`, "info");
      }
    });
  });

  client.on("reconnect", () => {
    setConnBadge("connecting");
    log("Mencoba menyambung ulang ke broker…", "info");
  });

  client.on("close", () => {
    setConnBadge("off");
  });

  client.on("error", (err) => {
    log(`Error koneksi: ${err.message}`, "error");
  });

  client.on("message", (topic, payload) => {
    const text = payload.toString();
    log(`[${topic}] ${text}`, "recv");

    if (topic === topicStatus(deviceId)) {
      let online = null;
      try {
        const parsed = JSON.parse(text);
        if (typeof parsed.online === "boolean") online = parsed.online;
      } catch {
        // bukan JSON (mis. balasan teks "OK move: ..."), anggap device online
        // karena baru saja mengirim sesuatu
        online = true;
      }
      if (online !== null) {
        setDeviceBadge(`Device: ${deviceId} (${online ? "online" : "offline"})`, online);
      }
    }
  });
}

function disconnect() {
  document.getElementById("connectionPanel").classList.remove("collapsed");
  releaseAll();
  if (client) {
    client.end(true);
    client = null;
  }
  setConnBadge("off");
  setDeviceBadge("Device: —", null);
  setFormEnabled(true);
  log("Koneksi diputus.", "info");
}

// ---------------------------------------------------------------------
// Kirim perintah
// ---------------------------------------------------------------------

function sendMove(dir) {
  showReadout(dir);
  if (demo) {
    log(`[demo] ${dir}, PWM ${dir === "S" ? 0 : currentSpeed()}`, "sent");
    return;
  }
  if (!client || !client.connected) return;
  const payload = JSON.stringify({ cmd: "move", dir, speed: dir === "S" ? 0 : currentSpeed() });
  client.publish(topicCmd(deviceId), payload);
  log(`[${topicCmd(deviceId)}] ${payload}`, "sent");
}

$("demoBtn").addEventListener("click", () => {
  releaseAll();
  demo = !demo;
  el.connectBtn.disabled = demo;
  $("demoBtn").textContent = demo ? "Keluar dari mode demo" : "Coba mode demo (tanpa robot)";
  if (demo) {
    el.connBadge.className = "badge badge-connecting";
    el.connBadge.textContent = "Mode demo";
    showTab("controlPanel");
  } else setConnBadge("off");
});

// robot offline atau broker putus: hentikan dan beri tahu
let linked = false;
const checkLink = () => {
  const on = el.connBadge.classList.contains("badge-on");
  if (on) linked = true;
  if (el.disconnectBtn.disabled) linked = false; // diputus oleh pengguna
  let message = "";
  if (linked && !on) message = "Koneksi ke broker terputus";
  else if (on && el.deviceBadge.classList.contains("badge-off")) message = "Robot offline";
  if (message && $("alert").textContent !== message) releaseAll();
  $("alert").textContent = message;
  $("alert").hidden = !message;
  $("demoBtn").hidden = !el.disconnectBtn.disabled;
};
const linkWatcher = new MutationObserver(checkLink);
[el.connBadge, el.deviceBadge, el.disconnectBtn].forEach((n) => linkWatcher.observe(n, { attributes: true }));
