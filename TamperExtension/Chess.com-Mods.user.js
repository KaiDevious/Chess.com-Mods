// ==UserScript==
// @name         Chess.com Mods
// @namespace    https://github.com/KaiDevious/Chess.com-Mods
// @version      0.1.2
// @description  Unified Chess.com Mods manager and module loader.
// @match        https://www.chess.com/*
// @match        https://chess.com/*
// @match        https://*.chess.com/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @connect      raw.githubusercontent.com
// ==/UserScript==

(() => {
  "use strict";
  if (window.__CHESS_MODS_MANAGER__) return;
  window.__CHESS_MODS_MANAGER__ = true;

  const ROOT = "https://raw.githubusercontent.com/KaiDevious/Chess.com-Mods/main/";
  const STORE = "chess-com-mods-settings-v1";
  const defaults = {
    theme: false,
    sevenPawns: true,
    timing: "end",
    skipAllowed: true
  };
  let settings = { ...defaults };
  try { settings = { ...defaults, ...JSON.parse(localStorage.getItem(STORE) || "{}") }; } catch {}
  const save = () => localStorage.setItem(STORE, JSON.stringify(settings));

  const cssId = "chess-mods-deltarune-theme";
  let finaleRunning = false;
  let lastGameKey = "";
  let startPlayed = false;
  let endPlayed = false;
  let panelOpen = false;

  function fetchText(path) {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: "GET", url: ROOT + path,
        onload: r => r.status >= 200 && r.status < 300 ? resolve(r.responseText) : reject(new Error("HTTP " + r.status)),
        onerror: reject
      });
    });
  }

  async function setTheme(enabled) {
    document.getElementById(cssId)?.remove();
    if (!enabled) return;
    try {
      const css = await fetchText("mods/deltarune-dark-world/theme.css");
      const style = document.createElement("style");
      style.id = cssId;
      style.textContent = css;
      document.head.appendChild(style);
    } catch (e) { console.error("[Chess.com Mods] Theme load failed", e); }
  }

  async function playSevenPawns() {
    if (!settings.sevenPawns || finaleRunning) return;
    finaleRunning = true;
    try {
      const source = await fetchText("mods/seven-souls/fast-finale.js");
      (0, eval)(source);
      window.setTimeout(() => { finaleRunning = false; }, 13000);
    } catch (e) {
      finaleRunning = false;
      console.error("[Chess.com Mods] Seven Pawns failed to load", e);
    }
  }

  const gamePath = () => /\/game\//i.test(location.pathname);
  const gameBoard = () => document.querySelector("wc-chess-board, chess-board, .board, #board-single");
  const gameOver = () => {
    const selectors = [
      "[data-cy='game-over-modal']", ".game-over-modal", ".game-over-modal-content",
      "[class*='game-over']", "[data-testid*='game-over']"
    ];
    if (selectors.some(s => document.querySelector(s))) return true;
    const text = document.body?.innerText?.slice(-5000) || "";
    return /game over|you won|you lost|draw by|checkmate/i.test(text) && !!gameBoard();
  };

  function watchGame() {
    const key = location.pathname + location.search;
    if (key !== lastGameKey) {
      lastGameKey = key;
      startPlayed = false;
      endPlayed = false;
    }
    const active = gamePath() && !!gameBoard();
    if (active && !startPlayed) {
      startPlayed = true;
      if (settings.timing === "start" || settings.timing === "both") playSevenPawns();
    }
    if (active && gameOver() && !endPlayed) {
      endPlayed = true;
      if (settings.timing === "end" || settings.timing === "both") playSevenPawns();
    }
  }

  const css = `
    #chess-mods-trigger{height:36px;padding:0 13px;border:0;border-radius:8px;background:#81b64c;color:#fff;font:700 13px/1 Arial,sans-serif;cursor:pointer;display:inline-flex;align-items:center;gap:8px}
    #chess-mods-trigger:hover{background:#91c65a}\n    #chess-mods-trigger.cm-floating{position:fixed;z-index:2147483001;top:12px;right:16px;box-shadow:0 4px 14px #0005}
    #chess-mods-panel{position:fixed;z-index:2147483000;top:var(--chess-mods-top,64px);left:0;right:0;max-height:min(72vh,680px);overflow:auto;background:#262522;color:#f2f2f2;border-bottom:1px solid #45443f;border-radius:0 0 14px 14px;box-shadow:0 18px 38px #0006;transform:translateY(-12px);opacity:0;visibility:hidden;transition:transform .24s ease,opacity .24s ease,visibility .24s; font:14px/1.45 Arial,sans-serif}
    #chess-mods-panel.open{transform:translateY(0);opacity:1;visibility:visible}
    #chess-mods-panel .cm-wrap{max-width:980px;margin:auto;padding:22px 24px 26px}
    #chess-mods-panel .cm-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:18px}
    #chess-mods-panel h2{font-size:19px;margin:0;color:#fff}
    #chess-mods-panel .cm-active{color:#a9df79;font-size:11px;font-weight:700;letter-spacing:.08em}
    #chess-mods-panel .cm-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}
    #chess-mods-panel .cm-card{background:#302f2b;border:1px solid #45443f;border-radius:10px;padding:15px}
    #chess-mods-panel .cm-card strong{display:block;margin-bottom:5px}
    #chess-mods-panel .cm-muted{color:#aaa9a4;font-size:12px}
    #chess-mods-panel button,#chess-mods-panel select{font:inherit}
    #chess-mods-panel .cm-action{border:1px solid #55544e;background:#393832;color:#f4f4f4;border-radius:7px;padding:8px 11px;cursor:pointer}
    #chess-mods-panel .cm-action:hover{border-color:#81b64c}
    #chess-mods-panel select{background:#24231f;color:white;border:1px solid #5a5952;border-radius:7px;padding:7px;width:100%;margin-top:8px}
    #chess-mods-panel label{display:flex;align-items:center;justify-content:space-between;gap:12px}
    #chess-mods-panel input[type=checkbox]{accent-color:#81b64c;width:17px;height:17px}
    @media(prefers-reduced-motion:reduce){#chess-mods-panel{transition:none}}
  `;
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  function findNav() {
    return document.querySelector("header nav, .site-header nav, #header nav, header [role=navigation]") ||
      document.querySelector("header");
  }

  function buildPanel() {
    const panel = document.createElement("section");
    panel.id = "chess-mods-panel";
    panel.innerHTML = `
      <div class="cm-wrap">
        <div class="cm-head"><div><h2>Chess.com Mods</h2><div class="cm-muted">Customization center</div></div><span class="cm-active">● ACTIVE</span></div>
        <div class="cm-grid">
          <div class="cm-card"><strong>Seven Pawns</strong><div class="cm-muted">Double Heartbeat Finale animation</div><label style="margin-top:12px">Enable animation <input id="cm-seven" type="checkbox"></label><div class="cm-muted" style="margin-top:12px">Play animation</div><select id="cm-timing"><option value="start">At game start</option><option value="end">At game end</option><option value="both">At both start and end</option><option value="manual">Manual only</option></select><button class="cm-action" id="cm-replay" style="margin-top:10px">▶ Play now</button></div>
          <div class="cm-card"><strong>Deltarune — Dark World</strong><div class="cm-muted">Dark World board atmosphere and custom pieces</div><label style="margin-top:12px">Enable theme <input id="cm-theme" type="checkbox"></label></div>
          <div class="cm-card"><strong>Module library</strong><div class="cm-muted">Modules are loaded from the repository, so updates can be published without replacing this manager.</div><a href="https://github.com/KaiDevious/Chess.com-Mods/tree/main/mods" target="_blank" rel="noopener" style="display:inline-block;color:#a9df79;margin-top:12px">Browse repository modules ↗</a></div>
          <div class="cm-card"><strong>Manager settings</strong><div class="cm-muted">Your module preferences are saved in this browser.</div><button class="cm-action" id="cm-reset" style="margin-top:12px">Reset settings</button></div>
        </div>
      </div>`;
    panel.querySelector("#cm-seven").checked = settings.sevenPawns;
    panel.querySelector("#cm-theme").checked = settings.theme;
    panel.querySelector("#cm-timing").value = settings.timing;
    panel.querySelector("#cm-seven").addEventListener("change", e => { settings.sevenPawns = e.target.checked; save(); });
    panel.querySelector("#cm-theme").addEventListener("change", e => { settings.theme = e.target.checked; save(); setTheme(settings.theme); });
    panel.querySelector("#cm-timing").addEventListener("change", e => { settings.timing = e.target.value; save(); });
    panel.querySelector("#cm-replay").addEventListener("click", playSevenPawns);
    panel.querySelector("#cm-reset").addEventListener("click", () => {
      settings = { ...defaults }; save();
      panel.querySelector("#cm-seven").checked = settings.sevenPawns;
      panel.querySelector("#cm-theme").checked = settings.theme;
      panel.querySelector("#cm-timing").value = settings.timing;
      setTheme(settings.theme);
    });
    document.body.appendChild(panel);
    return panel;
  }

  let panel;
  function buildUI() {
    if (document.getElementById("chess-mods-trigger")) return;
    if (!document.body) return;
    const nav = findNav();
    const trigger = document.createElement("button");
    trigger.id = "chess-mods-trigger";
    trigger.type = "button";
    trigger.innerHTML = 'Mods <span aria-hidden="true">⌄</span>';
    trigger.addEventListener("click", () => {
      panelOpen = !panelOpen;
      panel.classList.toggle("open", panelOpen);
      trigger.setAttribute("aria-expanded", String(panelOpen));
      trigger.lastElementChild.textContent = panelOpen ? "⌃" : "⌄";
      const rect = nav ? nav.getBoundingClientRect() : trigger.getBoundingClientRect();
      panel.style.setProperty("--chess-mods-top", Math.max(0, rect.bottom) + "px");
    });
    if (nav) {
      nav.appendChild(trigger);
    } else {
      trigger.classList.add("cm-floating");
      document.body.appendChild(trigger);
    }
    panel = buildPanel();
    const isTypingTarget = target => {
      if (!(target instanceof Element)) return false;
      return !!target.closest("input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='textbox']");
    };
    const togglePanel = () => {
      panelOpen = !panelOpen;
      panel.classList.toggle("open", panelOpen);
      trigger.setAttribute("aria-expanded", String(panelOpen));
      trigger.lastElementChild.textContent = panelOpen ? "⌃" : "⌄";
      const rect = nav ? nav.getBoundingClientRect() : trigger.getBoundingClientRect();
      panel.style.setProperty("--chess-mods-top", Math.max(0, rect.bottom) + "px");
    };
    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && panelOpen) {
        panelOpen = false; panel.classList.remove("open");
        trigger.setAttribute("aria-expanded", "false");
        trigger.lastElementChild.textContent = "⌄";
        return;
      }
      if (e.key.toLowerCase() === "a" && !e.repeat && !e.altKey && !e.ctrlKey && !e.metaKey && !isTypingTarget(e.target)) {
        e.preventDefault();
        togglePanel();
      }
    });
    // Standard gamepad mapping: button 0 is the A / bottom face button.
    let gamepadAWasPressed = false;
    const pollGamepadA = () => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pressed = Array.from(pads).some(pad => pad && pad.connected && pad.buttons[0]?.pressed);
      if (pressed && !gamepadAWasPressed && !isTypingTarget(document.activeElement)) togglePanel();
      gamepadAWasPressed = pressed;
      requestAnimationFrame(pollGamepadA);
    };
    requestAnimationFrame(pollGamepadA);
    document.addEventListener("click", e => {
      if (panelOpen && !panel.contains(e.target) && !trigger.contains(e.target)) {
        panelOpen = false; panel.classList.remove("open");
        trigger.setAttribute("aria-expanded", "false");
      }
    });
  }

  setTheme(settings.theme);
  buildUI();
  new MutationObserver(() => { buildUI(); watchGame(); }).observe(document.documentElement, { childList: true, subtree: true });
  setInterval(watchGame, 1200);
  console.log("[Chess.com Mods] Manager loaded.");
})();
