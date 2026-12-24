// ==UserScript==
// @name         Chess.com Mods
// @namespace    https://github.com/KaiDevious/Chess.com-Mods
// @version      0.1.8
// @description  Unified Chess.com Mods manager and module loader.
// @match        https://www.chess.com/*
// @match        https://chess.com/*
// @match        https://*.chess.com/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      raw.githubusercontent.com
// @connect      cdn.jsdelivr.net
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
    const urls = [
      ROOT + path,
      "https://cdn.jsdelivr.net/gh/KaiDevious/Chess.com-Mods@main/" + path
    ];
    const attempt = index => new Promise((resolve, reject) => {
      if (index >= urls.length) return reject(new Error("Module download failed from GitHub and jsDelivr."));
      GM_xmlhttpRequest({
        method: "GET",
        url: urls[index],
        timeout: 15000,
        onload: response => {
          if (response.status >= 200 && response.status < 300 && response.responseText) {
            resolve(response.responseText);
          } else {
            attempt(index + 1).then(resolve, reject);
          }
        },
        onerror: () => attempt(index + 1).then(resolve, reject),
        ontimeout: () => attempt(index + 1).then(resolve, reject)
      });
    });
    return attempt(0);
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
    :root{--cm-accent:#83bd52;--cm-accent-bright:#b5ef83;--cm-accent-rgb:131,189,82}
    :root[data-cm-theme="purple"]{--cm-accent:#a78bfa;--cm-accent-bright:#d1c1ff;--cm-accent-rgb:167,139,250}
    :root[data-cm-theme="blue"]{--cm-accent:#60a5fa;--cm-accent-bright:#a5d0ff;--cm-accent-rgb:96,165,250}
    :root[data-cm-theme="red"]{--cm-accent:#fb7185;--cm-accent-bright:#ffb1bd;--cm-accent-rgb:251,113,133}
    :root[data-cm-theme="orange"]{--cm-accent:#f59e0b;--cm-accent-bright:#ffd18a;--cm-accent-rgb:245,158,11}
    #chess-mods-trigger{height:36px;padding:0 15px;border:1px solid rgba(var(--cm-accent-rgb),.3);border-radius:11px;background:linear-gradient(135deg,rgba(var(--cm-accent-rgb),.22),rgba(18,22,20,.94));color:#f4f7f2;font:700 13px/1 Arial,sans-serif;cursor:pointer;display:inline-flex;align-items:center;gap:12px;backdrop-filter:blur(16px);box-shadow:0 5px 18px #0003,inset 0 1px #ffffff14;transition:transform .2s,border-color .2s,box-shadow .2s}
    #chess-mods-trigger:hover{border-color:var(--cm-accent);transform:translateY(-1px);box-shadow:0 7px 22px rgba(var(--cm-accent-rgb),.2)}
    #chess-mods-trigger:active{transform:scale(.97)}
    #chess-mods-trigger span{color:var(--cm-accent-bright);font-size:15px}
    #chess-mods-trigger.cm-floating{position:fixed;z-index:2147483001;top:12px;right:16px}
    #chess-mods-panel{position:fixed;z-index:2147483000;top:var(--chess-mods-top,64px);left:16px;right:16px;max-height:min(78vh,760px);overflow:auto;background:linear-gradient(145deg,rgba(24,29,27,.97),rgba(13,17,16,.97));color:#eef3ef;border:1px solid rgba(255,255,255,.1);border-top:1px solid rgba(var(--cm-accent-rgb),.55);border-radius:0 0 22px 22px;box-shadow:0 28px 80px #0009,0 0 45px rgba(var(--cm-accent-rgb),.09),inset 0 1px #ffffff0b;backdrop-filter:blur(28px) saturate(140%);transform:translateY(-16px) scale(.99);transform-origin:top center;opacity:0;visibility:hidden;pointer-events:none;filter:blur(4px);transition:transform .28s cubic-bezier(.2,.8,.2,1),opacity .22s ease,filter .22s ease,visibility .28s;font:14px/1.5 Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
    #chess-mods-panel.open{transform:translateY(0) scale(1);opacity:1;visibility:visible;pointer-events:auto;filter:blur(0);animation:cm-panel-in .34s cubic-bezier(.16,1,.3,1) both}
    @keyframes cm-panel-in{from{clip-path:inset(0 0 100% 0 round 0 0 22px 22px)}to{clip-path:inset(0 0 0 0 round 0 0 22px 22px)}}
    #chess-mods-panel .cm-wrap{max-width:1120px;margin:auto;padding:25px clamp(18px,3vw,36px) 30px}
    #chess-mods-panel .cm-head{display:flex;align-items:center;justify-content:space-between;gap:18px;margin-bottom:22px;padding-bottom:19px;border-bottom:1px solid #ffffff12}
    #chess-mods-panel .cm-brand{display:flex;align-items:center;gap:14px}
    #chess-mods-panel .cm-mark{width:43px;height:43px;display:grid;place-items:center;border-radius:14px;background:linear-gradient(145deg,rgba(var(--cm-accent-rgb),.25),rgba(var(--cm-accent-rgb),.06));border:1px solid rgba(var(--cm-accent-rgb),.38);color:var(--cm-accent-bright);font-size:21px;box-shadow:0 0 25px rgba(var(--cm-accent-rgb),.12)}
    #chess-mods-panel h2{font-size:21px;line-height:1.2;letter-spacing:-.045em;margin:0;color:#f7faf7;font-weight:750}
    #chess-mods-panel .cm-subtitle{color:#8d9a91;font-size:12px;margin-top:4px}
    #chess-mods-panel .cm-active{display:inline-flex;align-items:center;gap:8px;color:#a9d88b;font-size:10px;font-weight:750;letter-spacing:.12em;padding:8px 11px;border:1px solid rgba(var(--cm-accent-rgb),.2);background:rgba(var(--cm-accent-rgb),.07);border-radius:999px}
    #chess-mods-panel .cm-active:before{content:"";width:6px;height:6px;border-radius:50%;background:var(--cm-accent);box-shadow:0 0 10px var(--cm-accent)}
    #chess-mods-panel .cm-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,245px),1fr));gap:14px}
    #chess-mods-panel .cm-card{position:relative;overflow:hidden;min-height:150px;background:linear-gradient(145deg,rgba(37,45,40,.92),rgba(25,31,28,.92));border:1px solid #ffffff12;border-radius:17px;padding:19px;box-shadow:inset 0 1px #ffffff08;transition:transform .22s,border-color .22s,background .22s,box-shadow .22s}
    #chess-mods-panel .cm-card:before{content:"";position:absolute;inset:0 auto auto 0;width:100%;height:1px;background:linear-gradient(90deg,transparent,rgba(var(--cm-accent-rgb),.55),transparent);opacity:.5}
    #chess-mods-panel .cm-card:hover{border-color:rgba(var(--cm-accent-rgb),.42);transform:translateY(-3px);background:linear-gradient(145deg,rgba(42,53,46,.96),rgba(26,34,29,.96));box-shadow:0 14px 32px #0003,0 0 25px rgba(var(--cm-accent-rgb),.06)}
    #chess-mods-panel .cm-card strong{display:block;margin:0 0 7px;color:#f1f6f1;font-size:14px;font-weight:700;letter-spacing:-.015em}
    #chess-mods-panel .cm-muted{color:#98a59c;font-size:12px;line-height:1.55}
    #chess-mods-panel button,#chess-mods-panel select{font:inherit}
    #chess-mods-panel .cm-action{border:1px solid rgba(var(--cm-accent-rgb),.32);background:rgba(var(--cm-accent-rgb),.12);color:#e8f5e2;border-radius:10px;padding:9px 13px;font-size:12px;font-weight:650;cursor:pointer;transition:background .18s,border-color .18s,transform .18s}
    #chess-mods-panel .cm-action:hover{border-color:var(--cm-accent);background:rgba(var(--cm-accent-rgb),.2)}
    #chess-mods-panel .cm-action:active{transform:scale(.97)}
    #chess-mods-panel select{background:#171e1a;color:#edf4ee;border:1px solid #ffffff20;border-radius:10px;padding:9px 11px;width:100%;margin-top:9px;outline:none}
    #chess-mods-panel select:focus{border-color:var(--cm-accent);box-shadow:0 0 0 3px rgba(var(--cm-accent-rgb),.12)}
    #chess-mods-panel label{display:flex;align-items:center;justify-content:space-between;gap:12px;color:#dce5dd;font-size:12px}
    #chess-mods-panel input[type=checkbox]{appearance:none;width:36px;height:21px;flex:0 0 36px;border-radius:999px;background:#465149;border:1px solid #ffffff18;position:relative;cursor:pointer;transition:background .2s}
    #chess-mods-panel input[type=checkbox]:after{content:"";position:absolute;width:15px;height:15px;left:2px;top:2px;border-radius:50%;background:#d8e0da;transition:transform .2s,background .2s}
    #chess-mods-panel input[type=checkbox]:checked{background:var(--cm-accent);border-color:var(--cm-accent)}
    #chess-mods-panel input[type=checkbox]:checked:after{transform:translateX(15px);background:#142010}
    #chess-mods-panel a{color:var(--cm-accent-bright)!important;text-decoration:none;font-size:12px;font-weight:650}
    #chess-mods-panel a:hover{text-decoration:underline}
    @media(max-width:600px){#chess-mods-panel{left:7px;right:7px;border-radius:0 0 17px 17px}#chess-mods-panel .cm-head{align-items:flex-start}#chess-mods-panel .cm-active{font-size:9px;padding:7px 9px}}
    @media(prefers-reduced-motion:reduce){#chess-mods-panel,#chess-mods-panel *,#chess-mods-trigger{animation:none!important;transition:none!important}}
  `;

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
        <div class="cm-head"><div class="cm-brand"><div class="cm-mark">♞</div><div><h2>Mods Center</h2><div class="cm-subtitle">Your Chess.com experience, refined.</div></div></div><span class="cm-active">MANAGER ONLINE</span></div>
        <div class="cm-grid">
          <div class="cm-card"><strong>Seven Pawns</strong><div class="cm-muted">Double Heartbeat Finale animation</div><label style="margin-top:12px">Enable animation <input id="cm-seven" type="checkbox"></label><div class="cm-muted" style="margin-top:12px">Play animation</div><select id="cm-timing"><option value="start">At game start</option><option value="end">At game end</option><option value="both">At both start and end</option><option value="manual">Manual only</option></select><button class="cm-action" id="cm-replay" style="margin-top:10px">▶ Play now</button></div>
          <div class="cm-card"><strong>Deltarune — Dark World</strong><div class="cm-muted">Dark World board atmosphere and custom pieces</div><label style="margin-top:12px">Enable theme <input id="cm-theme" type="checkbox"></label></div>
          <div class="cm-card"><strong>Local Engine Test</strong><div class="cm-muted">Run a self-play sandbox that chooses legal moves and completes at least five plies. It never touches a live Chess.com game.</div><button class="cm-action" id="cm-engine-test" style="margin-top:12px">Launch test</button></div><div class="cm-card"><strong>Coach Move Marker</strong><div class="cm-muted">In Chess.com computer/bot games, calculate a suggested move and draw an arrow on the board. You make every move yourself.</div><button class="cm-action" id="cm-coach-marker" style="margin-top:12px">Enable move marker</button></div><div class="cm-card"><strong>Module library</strong><div class="cm-muted">Modules are loaded from the repository, so updates can be published without replacing this manager.</div><a href="https://github.com/KaiDevious/Chess.com-Mods/tree/main/mods" target="_blank" rel="noopener" style="display:inline-block;color:#a9df79;margin-top:12px">Browse repository modules ↗</a></div>
          <div class="cm-card"><strong>Dropdown appearance</strong><div class="cm-muted">Choose the accent color for the Mods menu.</div><select id="cm-accent"><option value="green">Chess green</option><option value="purple">Purple glow</option><option value="blue">Electric blue</option><option value="red">Crimson</option><option value="orange">Amber</option></select><div class="cm-muted" style="margin-top:12px">Your preferences are saved in this browser.</div><button class="cm-action" id="cm-reset" style="margin-top:12px">Reset settings</button></div>
        </div>
      </div>`;
    panel.querySelector("#cm-seven").checked = settings.sevenPawns;
    panel.querySelector("#cm-theme").checked = settings.theme;
    panel.querySelector("#cm-timing").value = settings.timing;
    panel.querySelector("#cm-accent").value = settings.accentTheme || "green";
    applyAccentTheme(settings.accentTheme || "green");
    panel.querySelector("#cm-seven").addEventListener("change", e => { settings.sevenPawns = e.target.checked; save(); });
    panel.querySelector("#cm-theme").addEventListener("change", e => { settings.theme = e.target.checked; save(); setTheme(settings.theme); });
    panel.querySelector("#cm-timing").addEventListener("change", e => { settings.timing = e.target.value; save(); });
    panel.querySelector("#cm-accent").addEventListener("change", e => { settings.accentTheme = e.target.value; save(); applyAccentTheme(settings.accentTheme); });
    panel.querySelector("#cm-replay").addEventListener("click", playSevenPawns);
    panel.querySelector("#cm-coach-marker").addEventListener("click", async () => {
      try {
        const source = await fetchText("mods/coach-assist/coach-move-marker.js");
        (0, eval)(source);
      } catch (e) {
        console.error("[Chess.com Mods] Coach marker failed to load", e);
        alert("Could not load Coach Move Marker. Check your connection and try again.");
      }
    });
    panel.querySelector("#cm-engine-test").addEventListener("click", async () => {
      try {
        const source = await fetchText("mods/engine-test/local-engine-test.js");
        (0, eval)(source);
      } catch (e) {
        console.error("[Chess.com Mods] Local engine test failed to load", e);
        alert("Could not load the local engine test. Check your connection and try again.");
      }
    });
    panel.querySelector("#cm-reset").addEventListener("click", () => {
      settings = { ...defaults }; save();
      panel.querySelector("#cm-seven").checked = settings.sevenPawns;
      panel.querySelector("#cm-theme").checked = settings.theme;
      panel.querySelector("#cm-timing").value = settings.timing;
      panel.querySelector("#cm-accent").value = settings.accentTheme;
      applyAccentTheme(settings.accentTheme);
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
      if ((e.code === "KeyA" || e.key?.toLowerCase() === "a") && !e.repeat && !e.altKey && !e.ctrlKey && !e.metaKey && !isTypingTarget(e.target)) {
        e.preventDefault();
        e.stopPropagation();
        togglePanel();
      }
    }, true);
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
