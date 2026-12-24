// ==UserScript==
// @name         Chess.com Mods
// @namespace    https://github.com/KaiDevious/Chess.com-Mods
// @version      0.1.3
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
    skipAllowed: true,
    accentTheme: "green"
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
    :root{--cm-accent:#81b64c;--cm-accent-bright:#a5dc6d;--cm-accent-rgb:129,182,76}
    :root[data-cm-theme="purple"]{--cm-accent:#9b7bdb;--cm-accent-bright:#c0a7ff;--cm-accent-rgb:155,123,219}
    :root[data-cm-theme="blue"]{--cm-accent:#4c9ed9;--cm-accent-bright:#83c7ff;--cm-accent-rgb:76,158,217}
    :root[data-cm-theme="red"]{--cm-accent:#d65b65;--cm-accent-bright:#ff9299;--cm-accent-rgb:214,91,101}
    :root[data-cm-theme="orange"]{--cm-accent:#d88a42;--cm-accent-bright:#ffc078;--cm-accent-rgb:216,138,66}
    #chess-mods-trigger{height:36px;padding:0 14px;border:1px solid transparent;border-radius:9px;background:linear-gradient(135deg,var(--cm-accent),color-mix(in srgb,var(--cm-accent) 72%,#222));color:#fff;font:700 13px/1 Arial,sans-serif;cursor:pointer;display:inline-flex;align-items:center;gap:9px;transition:transform .18s ease,filter .18s ease,box-shadow .18s ease;box-shadow:0 2px 9px rgba(var(--cm-accent-rgb),.22)}
    #chess-mods-trigger:hover{filter:brightness(1.13);transform:translateY(-1px);box-shadow:0 5px 16px rgba(var(--cm-accent-rgb),.35)}
    #chess-mods-trigger:active{transform:scale(.96)}
    #chess-mods-trigger.cm-floating{position:fixed;z-index:2147483001;top:12px;right:16px}
    #chess-mods-panel{position:fixed;z-index:2147483000;top:var(--chess-mods-top,64px);left:0;right:0;max-height:min(76vh,720px);overflow:auto;background:linear-gradient(145deg,#292824 0%,#22211f 70%,#201f1d 100%);color:#f2f2f2;border-bottom:1px solid rgba(var(--cm-accent-rgb),.5);border-radius:0 0 17px 17px;box-shadow:0 22px 55px #0009,0 2px 22px rgba(var(--cm-accent-rgb),.16);transform:translateY(-22px) scale(.985);transform-origin:top center;opacity:0;visibility:hidden;pointer-events:none;filter:blur(5px);transition:transform .32s cubic-bezier(.2,.85,.25,1),opacity .24s ease,filter .28s ease,visibility .32s; font:14px/1.45 Arial,sans-serif}
    #chess-mods-panel.open{transform:translateY(0) scale(1);opacity:1;visibility:visible;pointer-events:auto;filter:blur(0);animation:cm-panel-in .38s cubic-bezier(.16,1,.3,1) both}
    @keyframes cm-panel-in{0%{clip-path:inset(0 0 100% 0 round 0 0 17px 17px)}100%{clip-path:inset(0 0 0 0 round 0 0 17px 17px)}}
    #chess-mods-panel .cm-wrap{max-width:1040px;margin:auto;padding:24px 24px 28px}
    #chess-mods-panel .cm-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:19px;padding-bottom:15px;border-bottom:1px solid #ffffff13}
    #chess-mods-panel h2{font-size:20px;letter-spacing:-.03em;margin:0;color:#fff}
    #chess-mods-panel .cm-active{color:var(--cm-accent-bright);font-size:11px;font-weight:700;letter-spacing:.08em}
    #chess-mods-panel .cm-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:13px}
    #chess-mods-panel .cm-card{background:linear-gradient(145deg,#34332f,#2c2b28);border:1px solid #ffffff13;border-radius:12px;padding:16px;box-shadow:inset 0 1px #ffffff08;transition:border-color .2s ease,transform .2s ease,box-shadow .2s ease}
    #chess-mods-panel .cm-card:hover{border-color:rgba(var(--cm-accent-rgb),.48);transform:translateY(-2px);box-shadow:0 8px 22px #0003}
    #chess-mods-panel .cm-card strong{display:block;margin-bottom:5px}
    #chess-mods-panel .cm-muted{color:#aaa9a4;font-size:12px}
    #chess-mods-panel button,#chess-mods-panel select{font:inherit}
    #chess-mods-panel .cm-action{border:1px solid #55544e;background:#393832;color:#f4f4f4;border-radius:8px;padding:8px 11px;cursor:pointer;transition:background .18s,border-color .18s,transform .18s}
    #chess-mods-panel .cm-action:hover{border-color:var(--cm-accent);background:rgba(var(--cm-accent-rgb),.15)}
    #chess-mods-panel .cm-action:active{transform:scale(.97)}
    #chess-mods-panel select{background:#24231f;color:white;border:1px solid #5a5952;border-radius:8px;padding:8px;width:100%;margin-top:8px}
    #chess-mods-panel label{display:flex;align-items:center;justify-content:space-between;gap:12px}
    #chess-mods-panel input[type=checkbox]{accent-color:var(--cm-accent);width:17px;height:17px}
    #chess-mods-panel a{color:var(--cm-accent-bright)!important}
    @media(prefers-reduced-motion:reduce){#chess-mods-panel,#chess-mods-panel *,#chess-mods-trigger{animation:none!important;transition:none!important}}
  `
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  function applyAccentTheme(name) {
    const allowed = ["green","purple","blue","red","orange"];
    document.documentElement.dataset.cmTheme = allowed.includes(name) ? name : "green";
  }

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
          <div class="cm-card"><strong>Dropdown appearance</strong><div class="cm-muted">Choose the accent color for the Mods menu.</div><select id="cm-accent"><option value="green">Chess green</option><option value="purple">Purple glow</option><option value="blue">Electric blue</option><option value="red">Crimson</option><option value="orange">Amber</option></select><div class="cm-muted" style="margin-top:12px">Your preferences are saved in this browser.</div><button class="cm-action" id="cm-reset" style="margin-top:12px">Reset settings</button></div>
        </div>
      </div>`;
    panel.querySelector("#cm-seven").checked = settings.sevenPawns;
    panel.querySelector("#cm-theme").checked = settings.theme;
    panel.querySelector("#cm-timing").value = settings.timing;\n    panel.querySelector("#cm-accent").value = settings.accentTheme || "green";\n    applyAccentTheme(settings.accentTheme || "green");
    panel.querySelector("#cm-seven").addEventListener("change", e => { settings.sevenPawns = e.target.checked; save(); });
    panel.querySelector("#cm-theme").addEventListener("change", e => { settings.theme = e.target.checked; save(); setTheme(settings.theme); });
    panel.querySelector("#cm-timing").addEventListener("change", e => { settings.timing = e.target.value; save(); });\n    panel.querySelector("#cm-accent").addEventListener("change", e => { settings.accentTheme = e.target.value; save(); applyAccentTheme(settings.accentTheme); });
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
