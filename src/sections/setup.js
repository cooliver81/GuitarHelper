// Input setup: which device and channel, how sensitive, reference pitch. Live level meter to check it.

import { h, field, select, toggle, setMsg, fill } from "../ui/dom.js";
import { startMic, stopMic, applySettings, micInput, listInputs } from "../audio/mic.js";
import { settings, saveSettings } from "../store.js";
import { midiToName } from "../theory/notes.js";

const ID = "setup";

export function mount(root) {
  const s = settings();
  const meter = h("div", { class: "level" }, h("div", { class: "level-fill" }));
  const thresholdMark = h("div", { class: "level-mark" });
  meter.append(thresholdMark);
  const readout = h("div", { class: "muted" }, "Not listening yet.");
  const perInput = h("div", { class: "muted small" });
  const opened = h("div", { class: "muted small" });
  const msg = h("div", { class: "msg" }, "Start the test, play a few notes, and check the bar moves past the line.");
  const startBtn = h("button", { class: "btn primary", onclick: start }, "Test input");
  const stopBtn = h("button", { class: "btn", onclick: stop, disabled: true }, "Stop");
  const deviceSlot = h("span");
  let listening = false;

  const levelToPct = (rms) => Math.min(100, Math.max(0, (20 * Math.log10(rms + 1e-9) + 60) / 60 * 100)); // -60..0 dBFS
  const db = (rms) => `${Math.max(-60, Math.round(20 * Math.log10(rms + 1e-9)))} dB`;

  function update(patch) {
    Object.assign(s, patch);
    saveSettings(s);
    applySettings();
    thresholdMark.style.left = `${levelToPct(s.sensitivity)}%`;
  }

  async function renderDevices() {
    let inputs = [];
    try { inputs = await listInputs(); } catch { /* no device list: keep the default only */ }
    const opts = [["", "Browser default"], ...inputs.map((d) => [d.id, d.label])];
    if (s.deviceId && !inputs.some((d) => d.id === s.deviceId)) opts.push([s.deviceId, "Saved device (not found)"]);
    fill(deviceSlot, field("Input device", select(opts, s.deviceId, async (v) => {
      update({ deviceId: v });
      if (listening) await start(); // reopen on the new device
    })));
  }

  function showOpened() {
    const info = micInput();
    if (!info) { fill(opened); return; }
    const ch = info.channels === 1 ? "1 channel" : info.channels === 2 ? "2 channels" : "channels unknown";
    fill(opened, `Listening to: ${info.label || "unnamed input"} · ${ch}`);
    if (info.channels === 1 && s.channel !== "auto") {
      setMsg(msg, "The browser gives this device as one channel (inputs mixed together), so Input 1 / Input 2 can't be told apart. The mix is used.", "warn");
    }
  }

  function onReading(r) {
    meter.firstChild.style.width = `${levelToPct(r.level)}%`;
    meter.dataset.over = r.level >= s.sensitivity ? "yes" : "no";
    if (r.levels && r.levels.length === 2) perInput.textContent = `Input 1: ${db(r.levels[0])} · Input 2: ${db(r.levels[1])}`;
    else if (r.levels) perInput.textContent = `Level: ${db(r.levels[0])} (one channel)`;
    if (r.hasPitch) readout.textContent = `${midiToName(r.midi)} · ${r.freq.toFixed(1)} Hz · clarity ${(r.clarity * 100).toFixed(0)}%`;
  }

  async function start() {
    try {
      await startMic({ id: ID, onReading, onStop: halt });
      listening = true;
      startBtn.disabled = true;
      stopBtn.disabled = false;
      setMsg(msg, "Listening.", "good");
      showOpened();
      renderDevices(); // labels appear once the page has mic permission
    } catch (e) {
      setMsg(msg, `Microphone error: ${e.message}`, "bad");
    }
  }

  function halt(reason) {
    listening = false;
    startBtn.disabled = false;
    stopBtn.disabled = true;
    fill(opened);
    perInput.textContent = "";
    setMsg(msg, reason || "Stopped.");
  }

  function stop() {
    stopMic(ID);
    halt();
  }

  root.append(
    h("header", { class: "card-head" }, h("h2", {}, "Input setup"), h("p", { class: "muted" }, "Applies to every listening tool. Saved in this browser.")),
    h("div", { class: "row" },
      deviceSlot,
      field("Input channel", select([["auto", "Auto (louder one)"], ["1", "Input 1 / left"], ["2", "Input 2 / right"]], s.channel, (v) => { update({ channel: v }); showOpened(); })),
    ),
    h("p", { class: "muted small" }, "Pick your audio interface: the browser default may be a webcam or laptop mic. On a two-input interface, play and watch which input moves, then pick that channel."),
    h("div", { class: "row" },
      field("A4 =", select([432, 438, 439, 440, 441, 442, 443].map((f) => [f, `${f} Hz`]), s.a4, (v) => update({ a4: +v }))),
      field("Note must hold", select([[80, "80 ms (fast lines)"], [120, "120 ms"], [180, "180 ms (noisy room)"]], s.sustainMs, (v) => update({ sustainMs: +v }))),
    ),
    h("div", { class: "row" },
      field("Sensitivity", h("input", { type: "range", min: 0.002, max: 0.08, step: 0.001, value: s.sensitivity, oninput: (e) => update({ sensitivity: +e.target.value }) })),
      toggle("Echo cancellation (playing backing tracks through speakers)", s.echoCancellation, (v) => update({ echoCancellation: v })),
    ),
    h("p", { class: "muted small" }, "Echo cancellation lets the mic ignore the backing track from your speakers, but it can also eat sustained notes. Headphones or a direct guitar input are better. The change applies the next time a tool starts the mic."),
    h("div", { class: "controls" }, startBtn, stopBtn),
    meter, readout, perInput, opened, msg,
  );
  update({});
  renderDevices();
  return { onHide: () => stop() };
}
