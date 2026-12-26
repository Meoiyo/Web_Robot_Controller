// js/controller.js
// Menangani D-Pad (pointerdown/up/leave/cancel), slider kecepatan,
// dan dukungan keyboard (Arrow keys + Spasi).

const HOLD_REPEAT_MS = 150; // kirim ulang perintah "move" selagi tombol ditahan

const KEY_TO_DIR = {
  ArrowUp: "F",
  ArrowDown: "B",
  ArrowLeft: "L",
  ArrowRight: "R",
};

let holdInterval = null;
let activeDir = null;
let activeKey = null; // untuk mencegah keydown berulang dari auto-repeat OS

export function createController(el, { onSendMove }) {
  function currentSpeed() {
    return Number(el.speedRange.value);
  }

  function startHold(dir, buttonEl) {
    if (activeDir === dir) return;
    stopHold();
    activeDir = dir;
    buttonEl?.classList.add("pressed");
    onSendMove(dir, currentSpeed());
    if (dir !== "S") {
      holdInterval = setInterval(() => onSendMove(dir, currentSpeed()), HOLD_REPEAT_MS);
    }
  }

  function stopHold() {
    if (holdInterval) {
      clearInterval(holdInterval);
      holdInterval = null;
    }
    if (activeDir && activeDir !== "S") {
      onSendMove("S", 0);
    }
    activeDir = null;
    document.querySelectorAll(".dpad-btn.pressed").forEach((b) => b.classList.remove("pressed"));
  }

  // Slider kecepatan
  el.speedRange.addEventListener("input", () => {
    el.speedValue.textContent = el.speedRange.value;
  });

  // D-Pad pointer events
  el.dpad.querySelectorAll(".dpad-btn").forEach((btn) => {
    const dir = btn.dataset.dir;

    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      startHold(dir, btn);
    });
    btn.addEventListener("pointerup", () => stopHold());
    btn.addEventListener("pointerleave", () => {
      if (activeDir === dir) stopHold();
    });
    btn.addEventListener("pointercancel", () => stopHold());
  });

  // Stop tombol ditekan sekali saja (tidak perlu hold-repeat untuk berhenti)
  const stopBtn = document.querySelector(".dpad-stop");
  stopBtn?.addEventListener("pointerup", (e) => {
    e.preventDefault();
  });

  // Dukungan keyboard: panah arah + Spasi untuk berhenti
  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    if (e.code === "Space") {
      e.preventDefault();
      startHold("S", stopBtn);
      return;
    }
    const dir = KEY_TO_DIR[e.key];
    if (!dir) return;
    e.preventDefault();
    activeKey = e.key;
    const selector = { F: ".dpad-up", B: ".dpad-down", L: ".dpad-left", R: ".dpad-right" }[dir];
    startHold(dir, document.querySelector(selector));
  });

  window.addEventListener("keyup", (e) => {
    if (e.key === activeKey || e.code === "Space") {
      stopHold();
      activeKey = null;
    }
  });

  return { startHold, stopHold, currentSpeed };
}
