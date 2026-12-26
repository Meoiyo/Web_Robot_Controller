<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1" />
  <title>Controller Mobile Robot — Praktikum MQTT</title>
  <meta name="description" content="Halaman controller mobile robot via MQTT broker, bahan praktikum deploy web + IoT." />
  <link rel="stylesheet" href="style.css" />
</head>
<body data-theme="liquid" data-tab="connectionPanel">
  <div id="splash" aria-hidden="true"><b>Controller Mobile Robot</b></div>
  <div id="glow" aria-hidden="true"></div>
  <svg width="0" height="0" aria-hidden="true" style="position:absolute">
    <filter id="liquid">
      <feTurbulence type="fractalNoise" baseFrequency="0.012 0.03" numOctaves="1" result="n" />
      <feDisplacementMap in="SourceGraphic" in2="n" scale="18" xChannelSelector="R" yChannelSelector="G" />
    </filter>
  </svg>
  <header class="topbar glass">
    <h1>Controller Mobile Robot</h1>
    <div class="status-row">
        <span id="connBadge" class="badge badge-off">● Terputus</span>
        <span id="deviceBadge" class="badge badge-neutral">Device: —</span>
      </div>
  </header>

  <nav class="dock glass" aria-label="Lompat ke panel">
    <a href="#connectionPanel" aria-label="Koneksi" title="Koneksi"><svg viewBox="0 0 24 24"><path d="M5 12a10 10 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r="1"/></svg></a>
    <a href="#controlPanel" aria-label="Kendali" title="Kendali"><svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="11" rx="5"/><path d="M8 10v5M5.500 12.500h5M16 11h.01M18 14h.01"/></svg></a>
    <a href="#viewPanel" aria-label="Pengaturan" title="Pengaturan"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 4v16M12 8l6 0M12 12h8M12 16h6"/></svg></a>
    <a href="#logPanel" aria-label="Log" title="Log"><svg viewBox="0 0 24 24"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg></a>
  </nav>

  <button type="button" id="panicBtn" hidden>Stop</button>

  <div id="alert" role="alert" hidden></div>
  <dialog id="tour" class="glass">
    <h2>Cara mulai</h2>
    <ol><li>Isi data broker di tab Koneksi, atau coba mode demo.</li><li>Pilih D-pad, Analog, atau Balap di tab Kendali.</li><li>Lepas tombol untuk berhenti. Tema dan opsi ada di Pengaturan.</li></ol>
    <form method="dialog"><button>Mengerti</button></form>
  </dialog>

  <main class="container">
    <section class="panel glass" id="controlPanel">
      <h2>Kendali Robot</h2>

      <div class="seg" role="group" aria-label="Mode kendali">
        <button type="button" data-mode="dpad">D-pad</button>
        <button type="button" data-mode="analog">Analog</button>
        <button type="button" data-mode="race">Balap</button>
      </div>

      <button type="button" id="fullBtn">Layar penuh (mode Balap)</button>
      <div class="joystick" id="joystick" hidden aria-label="Joystick analog">
        <div class="knob" id="knob"></div>
      </div>
      <div class="race" id="race" hidden>
        <div class="pedals">
          <button type="button" class="gas" data-race="F"><svg class="ic" viewBox="0 0 24 24" style="rotate:0deg" aria-hidden="true"><path d="M12 5l8 13H4z"/></svg><span>Gas</span></button>
          <button type="button" class="brake" data-race="S"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6h12v12H6z"/></svg><span>Rem</span></button>
          <button type="button" data-race="B"><svg class="ic" viewBox="0 0 24 24" style="rotate:180deg" aria-hidden="true"><path d="M12 5l8 13H4z"/></svg><span>Mundur</span></button>
        </div>
        <div class="steer">
          <button type="button" data-race="L" aria-label="Belok kiri"><svg class="ic" viewBox="0 0 24 24" style="rotate:270deg" aria-hidden="true"><path d="M12 5l8 13H4z"/></svg></button>
          <button type="button" data-race="R" aria-label="Belok kanan"><svg class="ic" viewBox="0 0 24 24" style="rotate:90deg" aria-hidden="true"><path d="M12 5l8 13H4z"/></svg></button>
        </div>
      </div>
      <div id="fullStatus"></div>
      <p id="rotateHint">Putar HP ke posisi landscape</p>
      <p class="readout" id="readout" aria-live="off">Berhenti</p>

      <div class="dpad" id="dpad">
        <button class="dpad-btn dpad-up" data-dir="F" aria-label="Maju"><svg class="ic" viewBox="0 0 24 24" style="rotate:0deg" aria-hidden="true"><path d="M12 5l8 13H4z"/></svg><span>Maju</span></button>
        <button class="dpad-btn dpad-left" data-dir="L" aria-label="Kiri"><svg class="ic" viewBox="0 0 24 24" style="rotate:270deg" aria-hidden="true"><path d="M12 5l8 13H4z"/></svg><span>Kiri</span></button>
        <button class="dpad-btn dpad-stop" data-dir="S" aria-label="Stop"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6h12v12H6z"/></svg><span>Stop</span></button>
        <button class="dpad-btn dpad-right" data-dir="R" aria-label="Kanan"><svg class="ic" viewBox="0 0 24 24" style="rotate:90deg" aria-hidden="true"><path d="M12 5l8 13H4z"/></svg><span>Kanan</span></button>
        <button class="dpad-btn dpad-down" data-dir="B" aria-label="Mundur"><svg class="ic" viewBox="0 0 24 24" style="rotate:180deg" aria-hidden="true"><path d="M12 5l8 13H4z"/></svg><span>Mundur</span></button>
      </div>

      <div class="tray">
        <div class="speed-row">
        <label for="speedRange">Kecepatan PWM: <output id="speedValue">150</output> / 255</label>
        <input type="range" id="speedRange" min="0" max="255" value="150" />
      </div>
        <div class="gears" role="group" aria-label="Gigi kecepatan">
        <button type="button" data-gear="100">Gigi 1</button>
        <button type="button" data-gear="175">Gigi 2</button>
        <button type="button" data-gear="255">Gigi 3</button>
      </div>
      </div>
      <div id="shifter">
        <button type="button" id="shiftBtn" aria-label="Ganti gigi" aria-expanded="false">
          <svg viewBox="0 0 24 24"><path d="M5 5v14M12 5v14M19 5v7H5"/></svg><span id="shiftLabel">Manual</span>
        </button>
        <div id="shiftPop" class="glass" hidden>
          <button type="button" data-shift="100">1</button>
          <button type="button" data-shift="255">3</button>
          <button type="button" data-shift="175">2</button>
        </div>
      </div>
    </section>

    <section class="panel glass" id="connectionPanel">
      <h2>Koneksi ke Broker MQTT</h2>
      <details><summary>Dari mana data ini?</summary><p class="muted">
        Isi data broker MQTT milikmu sendiri (dibuat lewat EMQX Cloud, lihat modul
        "Deploy Halaman Web Controller ke Server &amp; Menghubungkan MQTT Broker ke
        IoT Device"). Data ini TIDAK dikirim ke mana pun selain langsung ke broker —
        tidak ada server perantara pada halaman ini.
      </p></details>

      <form id="connectForm" autocomplete="off">
        <div class="field">
          <label for="brokerHost">Host Broker</label>
          <input
            type="text"
            id="brokerHost"
            placeholder="contoh: xxxxxxxx.ala.ap-southeast-1.emqxsl.com"
            required
          />
        </div>

        <div class="field-row">
          <div class="field">
            <label for="brokerPort">Port WebSocket (WSS)</label>
            <input type="text" id="brokerPort" placeholder="8084" value="8084" required />
          </div>
          <div class="field">
            <label for="deviceId">Device ID</label>
            <input type="text" id="deviceId" placeholder="contoh: mr-xxxxxxxxxx" required />
          </div>
        </div>

        <div class="field-row">
          <div class="field">
            <label for="mqttUsername">Username</label>
            <input type="text" id="mqttUsername" placeholder="username broker" required />
          </div>
          <div class="field">
            <label for="mqttPassword">Password</label>
            <input type="password" id="mqttPassword" placeholder="password broker" required />
            <button type="button" id="peekBtn" aria-pressed="false">Lihat password</button>
          </div>
        </div>

        <label class="checkbox-row">
          <input type="checkbox" id="rememberMe" />
          Ingat data ini di browser ini (localStorage) — jangan dicentang di komputer bersama/lab umum.
        </label>

        <div class="button-row">
          <button type="submit" id="connectBtn" class="primary">Hubungkan</button>
          <button type="button" id="disconnectBtn" class="secondary" disabled>Putuskan</button>
        </div>
      </form>
      <button type="button" id="demoBtn">Coba mode demo (tanpa robot)</button>
    </section>

    <section class="panel glass" id="viewPanel">
      <h2>Pengaturan</h2>
      <div class="seg" role="group" aria-label="Tema tampilan">
      <button type="button" data-theme-set="liquid">Liquid</button>
      <button type="button" data-theme-set="neon">Neon</button>
      <button type="button" data-theme-set="clear">Clear</button>
      <button type="button" data-theme-set="mono">Mono</button>
      <button type="button" data-theme-set="milky">Milky</button>
    </div>
      <label class="checkbox-row"><input type="checkbox" id="smooth" checked /> Akselerasi halus (D-pad dan keyboard)</label>
      <label class="checkbox-row"><input type="checkbox" id="vibrate" checked /> Getaran tombol (Android)</label>
      <label class="checkbox-row"><input type="checkbox" id="swap" /> Tukar sisi (kidal)</label>
      <label class="checkbox-row"><input type="checkbox" id="calm" /> Mode tenang (matikan efek berat)</label>
      <details><summary>Cara pakai</summary><p class="hint">
        Tekan &amp; tahan tombol arah (atau geser analog) untuk bergerak, lepas untuk berhenti otomatis
        (meniru watchdog <code>CMD_TIMEOUT_MS</code> pada firmware ESP32). Bisa juga
        pakai tombol panah keyboard + Spasi (berhenti) setelah halaman ini di-klik.
      </p></details>
      <button type="button" id="tourBtn">Lihat tutorial</button>
    </section>

    <section class="panel glass" id="logPanel">
      <h2>Log Aktivitas</h2>
      <div id="logBox" class="log-box" aria-live="polite"></div>
      <button type="button" id="clearLogBtn" class="secondary small">Bersihkan Log</button>
    </section>
  </main>

  <footer class="footer">Praktikum Pengantar Robotika. Topic <code>mf/&lt;deviceId&gt;/cmd</code> dan <code>mf/&lt;deviceId&gt;/status</code></footer>

  <script src="https://unpkg.com/mqtt@5/dist/mqtt.min.js"></script>
  <script src="js/app.js"></script>
  <script src="js/mqtt.js"></script>
  <script src="js/controller.js"></script>
  <script src="js/racing.js"></script>
  <script src="js/settings.js"></script>
  <script src="js/ui.js"></script>
</body>
</html>
