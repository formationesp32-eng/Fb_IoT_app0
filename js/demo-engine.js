(function (global) {
  "use strict";

  const { Store } = global.FirePulse;

  let active = false;
  let timer = null;
  let simData = null;

  function createInitialData() {
    return {
      sensors: {
        temperature: 24.2,
        humidity: 49.5,
        pressure: 1014.2,
        voltage: 3.92,
        rssi: -61
      },
      status: {
        online: true,
        uptime: 1240,
        last_event: {
          node: "ESP32-S3-DevKit",
          heapFree: 192480,
          fw: "v2.4.1",
          state: "NOMINAL"
        }
      },
      actuators: {
        relay_pump: false,
        buzzer_pulse: false,
        fan_speed: 40,
        mode: "auto",
        led_rgb: "#3b82f6",
        command: "PING"
      }
    };
  }

  function createDemoWidgets() {
    return [
      {
        id: "demo_temp",
        type: "metric",
        title: "Température",
        key: "/sensors/temperature",
        cols: 2,
        rows: 1,
        options: { unit: "°C", warnHigh: 28, critHigh: 32, decimals: 1 }
      },
      {
        id: "demo_hum",
        type: "gauge",
        title: "Humidité",
        key: "/sensors/humidity",
        cols: 2,
        rows: 2,
        options: { min: 0, max: 100, unit: "%", warnHigh: 75, critHigh: 90 }
      },
      {
        id: "demo_online",
        type: "led",
        title: "État ESP32",
        key: "/status/online",
        cols: 1,
        rows: 1,
        options: { color: "green", onLabel: "EN LIGNE", offLabel: "HORS LIGNE" }
      },
      {
        id: "demo_relay",
        type: "toggle",
        title: "Relais Pompe",
        key: "/actuators/relay_pump",
        cols: 1,
        rows: 1,
        options: { onValue: true, offValue: false }
      },
      {
        id: "demo_chart",
        type: "chart",
        title: "Télémétrie Temps Réel",
        key: "",
        keys: ["/sensors/temperature", "/sensors/humidity"],
        cols: 3,
        rows: 2,
        options: {}
      },
      {
        id: "demo_fan",
        type: "slider",
        title: "Ventilateur PWM",
        key: "/actuators/fan_speed",
        cols: 2,
        rows: 1,
        options: { min: 0, max: 100, step: 5, unit: "%" }
      },
      {
        id: "demo_pulse",
        type: "button",
        title: "Buzzer / Test",
        key: "/actuators/buzzer_pulse",
        cols: 1,
        rows: 1,
        options: { label: "BIP", pulseMs: 1200, pressValue: true, resetValue: false }
      },
      {
        id: "demo_mode",
        type: "mode",
        title: "Mode Système",
        key: "/actuators/mode",
        cols: 2,
        rows: 1,
        options: { modes: ["auto", "manual", "eco", "boost"] }
      },
      {
        id: "demo_rgb",
        type: "rgb",
        title: "LED NeoPixel",
        key: "/actuators/led_rgb",
        cols: 2,
        rows: 2,
        options: { format: "hex" }
      },
      {
        id: "demo_log",
        type: "log",
        title: "Journal ESP32",
        key: "/status/last_event",
        cols: 2,
        rows: 2,
        options: {}
      },
      {
        id: "demo_sender",
        type: "sender",
        title: "Commande Série / JSON",
        key: "/actuators/command",
        cols: 2,
        rows: 1,
        options: { valueType: "auto" }
      }
    ];
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function tick() {
    if (!active || !simData) return;

    const fan = Number(simData.actuators.fan_speed) || 0;
    const coolingBias = (50 - fan) * 0.008;
    const temp = simData.sensors.temperature + (Math.random() - 0.48) * 0.7 + coolingBias;
    simData.sensors.temperature = Number(clamp(temp, 15, 38).toFixed(1));

    const hum = simData.sensors.humidity + (Math.random() - 0.5) * 1.4;
    simData.sensors.humidity = Number(clamp(hum, 25, 92).toFixed(1));

    const volt = simData.sensors.voltage + (Math.random() - 0.5) * 0.02;
    simData.sensors.voltage = Number(clamp(volt, 3.2, 4.2).toFixed(2));

    simData.sensors.rssi = Math.round(clamp(simData.sensors.rssi + (Math.random() - 0.5) * 3, -88, -42));
    simData.status.uptime += 2;

    if (simData.status.uptime % 6 === 0) {
      simData.status.last_event = {
        node: "ESP32-S3-DevKit",
        heapFree: 185000 + Math.floor(Math.random() * 12000),
        mode: simData.actuators.mode,
        temp: simData.sensors.temperature
      };
    }

    Store.setSnapshot(JSON.parse(JSON.stringify(simData)));
  }

  function writeValue(path, value) {
    if (!active || !simData) return;
    const parts = Store.normalizePath(path).slice(1).split("/");
    let cur = simData;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]] || typeof cur[parts[i]] !== "object") cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
    Store.setValueAtPath(path, value);
  }

  function start() {
    if (global.FirePulse.FirebaseClient) {
      global.FirePulse.FirebaseClient.disconnect(true);
    }
    active = true;
    simData = createInitialData();
    Store.setConnectionStatus("demo", "");
    Store.setSnapshot(JSON.parse(JSON.stringify(simData)));

    if (Store.state.widgets.length === 0) {
      Store.state.widgets = createDemoWidgets();
      Store.saveToStorage();
      Store.emit("widgets:changed", Store.state.widgets);
    }

    if (timer) clearInterval(timer);
    timer = setInterval(tick, 1500);
    Store.showToast("Mode Démo activé (ESP32 simulé).", "info");
  }

  function stop() {
    active = false;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function isActive() {
    return active;
  }

  global.FirePulse.DemoEngine = {
    start,
    stop,
    tick,
    writeValue,
    isActive,
    createDemoWidgets
  };
})(window);
