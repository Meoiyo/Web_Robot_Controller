// js/settings.js
// Menangani penyimpanan/pengambilan konfigurasi broker di localStorage
// serta status aktif/nonaktif form koneksi.

const STORAGE_KEY = "mf-controller-broker-config";

export function loadSavedConfig(el) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const cfg = JSON.parse(raw);
    el.host.value = cfg.host ?? "";
    el.port.value = cfg.port ?? "8084";
    el.deviceId.value = cfg.deviceId ?? "";
    el.username.value = cfg.username ?? "";
    el.password.value = cfg.password ?? "";
    el.remember.checked = true;
  } catch {
    // data korup / bukan JSON valid — abaikan saja
  }
}

export function persistConfig(el) {
  if (!el.remember.checked) {
    localStorage.removeItem(STORAGE_KEY);
    return;
  }
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      host: el.host.value.trim(),
      port: el.port.value.trim(),
      deviceId: el.deviceId.value.trim(),
      username: el.username.value.trim(),
      password: el.password.value,
    })
  );
}

export function setFormEnabled(el, enabled) {
  [el.host, el.port, el.deviceId, el.username, el.password, el.remember].forEach((input) => {
    input.disabled = !enabled;
  });
  el.connectBtn.disabled = !enabled;
  el.disconnectBtn.disabled = enabled;
}
