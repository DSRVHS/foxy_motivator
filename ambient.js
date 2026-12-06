(() => {
  "use strict";

  const menu = document.getElementById("soundMenu");
  const panel = document.getElementById("soundPanel");
  if (!menu || !panel) return;

  const soundRows = [
    {
      key: "forest",
      audio: document.getElementById("forestAudio"),
      button: document.getElementById("forestToggle"),
      state: document.getElementById("forestState"),
      volume: document.getElementById("forestVolume"),
      volumeLabel: document.getElementById("forestVolumeLabel"),
      initialVolume: 5
    },
    {
      key: "fire",
      audio: document.getElementById("fireAudio"),
      button: document.getElementById("fireToggle"),
      state: document.getElementById("fireState"),
      volume: document.getElementById("fireVolume"),
      volumeLabel: document.getElementById("fireVolumeLabel"),
      initialVolume: 10
    }
  ];

  let waitingForGesture = false;

  function setEnabled(row, enabled) {
    row.button.setAttribute("aria-pressed", String(enabled));
    row.button.setAttribute(
      "aria-label",
      (enabled ? "Выключить звук " : "Включить звук ") + (row.key === "forest" ? "леса" : "костра")
    );
    if (!enabled) {
      row.blocked = false;
      row.audio.pause();
      row.state.textContent = "Выкл.";
    } else {
      startSound(row);
    }
  }

  async function startSound(row) {
    if (row.button.getAttribute("aria-pressed") !== "true") return;
    if (!row.audio.paused) {
      row.state.textContent = "Вкл.";
      return;
    }
    if (row.pendingStart) return;
    row.pendingStart = true;
    try {
      await row.audio.play();
      if (row.button.getAttribute("aria-pressed") !== "true") {
        row.audio.pause();
        row.state.textContent = "Выкл.";
        return;
      }
      row.state.textContent = "Вкл.";
      row.blocked = false;
      waitingForGesture = soundRows.some((item) => item.blocked && item.button.getAttribute("aria-pressed") === "true");
    } catch (error) {
      if (row.button.getAttribute("aria-pressed") !== "true") {
        row.state.textContent = "Выкл.";
      } else if (error && error.name === "NotAllowedError") {
        row.blocked = true;
        row.state.textContent = "Ждёт касания";
        waitingForGesture = true;
      } else {
        row.state.textContent = "Недоступно";
        row.button.setAttribute("aria-pressed", "false");
        row.button.setAttribute("aria-label", "Включить звук " + (row.key === "forest" ? "леса" : "костра"));
      }
    } finally {
      row.pendingStart = false;
    }
  }

  function activatePendingSounds() {
    soundRows.forEach((row) => {
      if (row.blocked && row.button.getAttribute("aria-pressed") === "true") startSound(row);
    });
  }

  document.addEventListener("pointerdown", activatePendingSounds, true);
  document.addEventListener("keydown", activatePendingSounds, true);

  function closePanel() {
    panel.hidden = true;
    menu.setAttribute("aria-expanded", "false");
  }

  menu.addEventListener("click", () => {
    const open = panel.hidden;
    panel.hidden = !open;
    menu.setAttribute("aria-expanded", String(open));
  });

  document.addEventListener("pointerdown", (event) => {
    if (!panel.hidden && !panel.contains(event.target) && !menu.contains(event.target)) closePanel();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) {
      closePanel();
      menu.focus();
    }
  });

  soundRows.forEach((row) => {
    row.volume.value = String(row.initialVolume);
    row.volumeLabel.textContent = row.initialVolume + "%";
    row.audio.volume = row.initialVolume / 100;
    row.blocked = false;
    row.pendingStart = false;

    row.volume.addEventListener("input", () => {
      const value = Number(row.volume.value);
      row.audio.volume = value / 100;
      row.volumeLabel.textContent = value + "%";
    });

    row.button.addEventListener("click", () => {
      const enable = row.button.getAttribute("aria-pressed") !== "true";
      setEnabled(row, enable);
    });

    row.audio.addEventListener("error", () => {
      row.state.textContent = "Недоступно";
      row.blocked = false;
      row.button.setAttribute("aria-pressed", "false");
    });
  });

  soundRows.forEach((row) => startSound(row));
})();
