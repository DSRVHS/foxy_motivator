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
      defaultVolume: 18
    },
    {
      key: "fire",
      audio: document.getElementById("fireAudio"),
      button: document.getElementById("fireToggle"),
      state: document.getElementById("fireState"),
      volume: document.getElementById("fireVolume"),
      volumeLabel: document.getElementById("fireVolumeLabel"),
      defaultVolume: 22
    }
  ];

  function storedVolume(key, fallback) {
    try {
      const saved = window.localStorage.getItem("storybook-volume-" + key);
      if (saved === null) return fallback;
      return Math.max(0, Math.min(100, Number(saved) || 0));
    } catch (error) {
      return fallback;
    }
  }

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
    const initialVolume = storedVolume(row.key, row.defaultVolume);
    row.volume.value = String(initialVolume);
    row.volumeLabel.textContent = initialVolume + "%";
    row.audio.volume = initialVolume / 100;

    row.volume.addEventListener("input", () => {
      const value = Number(row.volume.value);
      row.audio.volume = value / 100;
      row.volumeLabel.textContent = value + "%";
      try {
        window.localStorage.setItem("storybook-volume-" + row.key, String(value));
      } catch (error) {}
    });

    row.button.addEventListener("click", async () => {
      const enable = row.button.getAttribute("aria-pressed") !== "true";
      row.button.setAttribute("aria-pressed", String(enable));
      row.button.setAttribute("aria-label", (enable ? "Выключить звук " : "Включить звук ") + (row.key === "forest" ? "леса" : "костра"));
      row.state.textContent = enable ? "Вкл." : "Выкл.";

      if (!enable) {
        row.audio.pause();
        return;
      }

      try {
        await row.audio.play();
        if (row.button.getAttribute("aria-pressed") !== "true") row.audio.pause();
      } catch (error) {
        row.button.setAttribute("aria-pressed", "false");
        row.button.setAttribute("aria-label", "Включить звук " + (row.key === "forest" ? "леса" : "костра"));
        row.state.textContent = "Недоступно";
      }
    });

    row.audio.addEventListener("error", () => {
      if (row.button.getAttribute("aria-pressed") === "true") row.state.textContent = "Недоступно";
    });
  });
})();
