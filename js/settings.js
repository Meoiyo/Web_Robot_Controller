// Simpan data, tema, mode, opsi, password, tutorial

// ---------------------------------------------------------------------
// Simpan/ambil konfigurasi dari localStorage (opsional, atas persetujuan user)
// ---------------------------------------------------------------------

function loadSavedConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const cfg = JSON.parse(raw);
    el.host.value = cfg.host ?? "";
    el.port.value = cfg.port ?? "8084";
    el.deviceId.value = cfg.deviceId ?? "";
    el.username.value = cfg.username ?? "";
    el.remember.checked = true;
    el.savePassword.checked = cfg.savePassword === true;
    if (el.savePassword.checked) {
      el.password.value = cfg.password ?? "";
    } else if ("password" in cfg) {
      // password dari versi lama: hapus dari penyimpanan
      delete cfg.password;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    }
  } catch {
    // data korup / bukan JSON valid — abaikan saja
  }
}

function persistConfig() {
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
      savePassword: el.savePassword.checked,
      ...(el.savePassword.checked && { password: el.password.value }),
    })
  );
}

// ---------------------------------------------------------------------
// Pilihan mode dan tema (disimpan di browser)
// ---------------------------------------------------------------------

function setupChoice(attr, key, fallback, apply) {
  const buttons = document.querySelectorAll(`[${attr}]`);
  const select = (value) => {
    apply(value);
    buttons.forEach((b) => b.setAttribute("aria-pressed", b.getAttribute(attr) === value));
    try { localStorage.setItem(key, value); } catch {}
  };
  buttons.forEach((b) => b.addEventListener("click", () => select(b.getAttribute(attr))));
  let saved = null;
  try { saved = localStorage.getItem(key); } catch {}
  const valid = [...buttons].some((b) => b.getAttribute(attr) === saved);
  select(valid ? saved : fallback);
}

let shown = null;

// mode lama mengerut jadi tetesan, mode baru mekar
setupChoice("data-mode", "mf-mode", "dpad", (mode) => {
  releaseAll();
  const views = { dpad: el.dpad, analog: joystick, race };
  const next = views[mode];
  const old = shown;
  if (old === next) return;
  shown = next;
  const swapView = () => Object.values(views).forEach((v) => (v.hidden = v !== shown));
  if (!old || calmMotion) return swapView();
  const drop = { scale: "0.15", opacity: 0, filter: "blur(10px)", borderRadius: "50%" };
  const full = { scale: "1", opacity: 1, filter: "blur(0px)" };
  old.animate([full, drop], 180).finished.then(() => {
    releaseAll();
    swapView();
    shown.animate([drop, { ...full, scale: "1.08", offset: 0.65 }, full], { duration: 480, easing: "ease-out" });
  });
});

// tema baru menyebar sebagai gumpalan cair dari tombol yang dipilih
function blob(x, y, radius, phase) {
  const points = Array.from({ length: 48 }, (_, i) => {
    const a = (i / 48) * Math.PI * 2;
    const r = radius * (1 + 0.16 * Math.sin(3 * a + phase) + 0.09 * Math.sin(5 * a - phase * 1.7));
    return `${x + r * Math.cos(a)}px ${y + r * Math.sin(a)}px`;
  });
  return `polygon(${points.join(",")})`;
}

setupChoice("data-theme-set", "mf-theme", "liquid", (theme) => {
  const change = () => (document.body.dataset.theme = theme);
  if (!document.startViewTransition || calmMotion || document.body.dataset.theme === theme) return change();
  const r = document.querySelector(`[data-theme-set="${theme}"]`).getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  // cukup besar agar lekukan terdalam tetap menutup sudut terjauh
  const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) * 1.4;
  document.startViewTransition(change).ready.then(() => {
    const frames = [0, 0.12, 0.28, 0.5, 0.75, 1].map((t, i) => blob(x, y, 10 + end * t, i * 1.1));
    document.documentElement.animate(
      { clipPath: frames },
      { duration: 900, easing: "ease-in-out", pseudoElement: "::view-transition-new(root)" }
    );
  });
});

// ---------------------------------------------------------------------
// Pengaturan, password, demo, peringatan, tutorial
// ---------------------------------------------------------------------

["smooth", "vibrate", "calm"].forEach((id) => {
  const box = $(id);
  const saved = store.get("mf-" + id);
  if (saved !== null) box.checked = saved === "1";
  box.addEventListener("change", () => store.set("mf-" + id, box.checked ? "1" : "0"));
});
const applyCalm = () => {
  calmMotion = reduced || $("calm").checked;
  document.body.classList.toggle("calm", $("calm").checked);
};
$("calm").addEventListener("change", applyCalm);
applyCalm();

// "Simpan password" hanya berlaku kalau data diingat
el.savePassword.addEventListener("change", () => {
  if (el.savePassword.checked) el.remember.checked = true;
});
el.remember.addEventListener("change", () => {
  if (!el.remember.checked) el.savePassword.checked = false;
});

// hapus data tersimpan, isian form, dan log
document.getElementById("forgetBtn").addEventListener("click", () => {
  if (!confirm("Hapus semua data koneksi dari browser ini?")) return;
  if (!el.disconnectBtn.disabled) disconnect();
  try { localStorage.removeItem(STORAGE_KEY); } catch {}
  el.form.reset();
  el.password.type = "password";
  document.getElementById("peekBtn").setAttribute("aria-pressed", "false");
  el.logBox.textContent = "";
  log("Konfigurasi koneksi sudah dihapus.");
});

// tombol mata: fokus dan posisi kursor tetap di tempat
$("peekBtn").addEventListener("pointerdown", (e) => e.preventDefault());
$("peekBtn").addEventListener("click", () => {
  const input = el.password;
  if (input.disabled) return;
  const { selectionStart, selectionEnd } = input;
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  $("peekBtn").setAttribute("aria-pressed", show);
  $("peekBtn").setAttribute("aria-label", show ? "Sembunyikan password" : "Lihat password");
  input.focus();
  requestAnimationFrame(() => input.setSelectionRange(selectionStart, selectionEnd));
});

$("tourBtn").addEventListener("click", () => $("tour").showModal());
if (!store.get("mf-tour")) {
  setTimeout(() => $("tour").showModal(), 1400);
  store.set("mf-tour", "1");
}
