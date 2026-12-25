// ==UserScript==
// @name         Chess.com Mods
// @namespace    https://github.com/KaiDevious/Chess.com-Mods
// @version      0.4.0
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
  const MOVE_MARK_SOURCE = "(() => {\n  \"use strict\";\n  if (window.__CM_COACH_MARKER__) return;\n  if (!/\\/play\\/(computer|bot)(\\/|$)/i.test(location.pathname)) {\n    alert(\"Move Mark only runs in Chess.com computer/bot games.\");\n    return;\n  }\n  window.__CM_COACH_MARKER__ = true;\n  const page = window;\n  const board = page.document.querySelector(\"wc-chess-board, chess-board\");\n  if (!board) {\n    window.__CM_COACH_MARKER__ = false;\n    alert(\"Could not find the Chess.com bot board. Open the game first, then launch the marker.\");\n    return;\n  }\n\n  let closed=false, timer=0, lastFen=\"\", thinking=false, game=null, overlay=null, label=null;\n  const originalPosition=board.style.position;\n  const css=document.createElement(\"style\");\n  css.textContent=\"#cm-coach-marker-svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:30;overflow:visible}\"+\n    \"#cm-coach-marker-label{position:fixed;z-index:2147483000;left:50%;bottom:22px;transform:translateX(-50%);padding:9px 14px;border:1px solid #a3e63566;border-radius:999px;background:#101a12ed;color:#eaffd7;font:600 12px/1.3 system-ui,sans-serif;box-shadow:0 8px 30px #0007;pointer-events:none}\"+\n    \"#cm-coach-marker-label button{margin-left:10px;border:0;background:transparent;color:#c5d8bd;font:inherit;pointer-events:auto;cursor:pointer}\";\n  document.head.appendChild(css);\n\n  const getFen=()=>{\n    try {\n      const candidates=[\n        typeof board.game?.getFEN===\"function\"?board.game.getFEN():null,\n        typeof board.getFEN===\"function\"?board.getFEN():null,\n        typeof board.game?.fen===\"string\"?board.game.fen:null,\n        board.getAttribute(\"fen\"),\n        board.getAttribute(\"data-fen\")\n      ];\n      return candidates.find(value=>typeof value===\"string\"&&value.split(\" \").length>=4)||\"\";\n    } catch { return \"\"; }\n  };\n  function getPlayerColor(){\n    try {\n      const value=typeof board.game?.getPlayingAs===\"function\"?board.game.getPlayingAs():\n        typeof board.getPlayingAs===\"function\"?board.getPlayingAs():null;\n      if(typeof value===\"string\"){\n        const v=value.toLowerCase();\n        if(v===\"w\"||v.includes(\"white\"))return \"w\";\n        if(v===\"b\"||v.includes(\"black\"))return \"b\";\n      }\n      if(value===1)return \"w\";\n      if(value===2)return \"b\";\n    } catch {}\n    const bottomClock=document.querySelector(\".clock-bottom\");\n    if(bottomClock?.classList.contains(\"clock-white\"))return \"w\";\n    if(bottomClock?.classList.contains(\"clock-black\"))return \"b\";\n    return board.classList.contains(\"flipped\")?\"b\":\"w\";\n  }\n\n  // Stockfish 19 single-threaded browser engine (GPL-3.0).\n  const ENGINE_BASE=\"https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/\";\n  const ENGINE_SCRIPT=ENGINE_BASE+\"stockfish-19-single.js\";\n  let engine=null,engineReady=null,pendingBestMove=null,engineResolve=null,engineReject=null;\n  function startEngine(){\n    if(engineReady)return engineReady;\n    engineReady=new Promise((resolve,reject)=>{\n      engineResolve=resolve;engineReject=reject;\n      const fallbackBase=\"https://unpkg.com/stockfish@19.0.2/bin/\";\n      const bootstrap=\"var engineBase=\"+JSON.stringify(ENGINE_BASE)+\";self.Module={locateFile:function(path){return engineBase+path;}};try{importScripts(\"+JSON.stringify(ENGINE_SCRIPT)+\");}catch(firstError){engineBase=\"+JSON.stringify(fallbackBase)+\";self.Module.locateFile=function(path){return engineBase+path;};try{importScripts(engineBase+'stockfish-19-single.js');}catch(secondError){setTimeout(function(){throw secondError;},0);}}\";\n      try{\n        const workerUrl=URL.createObjectURL(new Blob([bootstrap],{type:\"text/javascript\"}));\n        engine=new Worker(workerUrl);URL.revokeObjectURL(workerUrl);\n        engine.onmessage=event=>{\n          const line=String(event.data||\"\").trim();\n          if(line===\"uciok\"){engine.postMessage(\"setoption name Threads value 1\");engine.postMessage(\"setoption name Hash value 64\");engine.postMessage(\"isready\");}\n          else if(line===\"readyok\"){engineResolve?.();engineResolve=null;engineReject=null;}\n          else if(line.startsWith(\"bestmove \")){\n            const match=line.match(/^bestmove\\s+(\\S+)/),callback=pendingBestMove;pendingBestMove=null;\n            if(callback)callback(match&&match[1]!==\"(none)\"?match[1]:null);\n          }\n        };\n        engine.onerror=event=>{\n          const error=new Error(\"Stockfish failed to load. Check the engine download and browser console.\");\n          engineReject?.(error);engineReject=null;engineResolve=null;\n          if(pendingBestMove){const cb=pendingBestMove;pendingBestMove=null;cb(null,error);}\n          console.error(\"[Chess.com Mods] Stockfish worker error\",event);\n        };\n        engine.postMessage(\"uci\");\n      }catch(error){engineReject?.(error);engineReject=null;engineResolve=null;}\n    });\n    return engineReady;\n  }\n  function chooseMove(fen){\n    return startEngine().then(()=>new Promise((resolve,reject)=>{\n      if(!engine)return reject(new Error(\"Stockfish is unavailable.\"));\n      if(pendingBestMove){const old=pendingBestMove;pendingBestMove=null;old(null,new Error(\"Search replaced.\"));}\n      pendingBestMove=(uci,error)=>{\n        if(error)return reject(error);\n        if(!uci||!game.load(fen))return resolve(null);\n        try{resolve(game.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]||\"q\"})||null);}\n        catch(e){reject(e);}\n      };\n      engine.postMessage(\"stop\");engine.postMessage(\"position fen \"+fen);engine.postMessage(\"go movetime 2500\");\n    }));\n  }\n  function squarePoint(square,color){\n    const file=square.charCodeAt(0)-97,rank=Number(square[1])-1;\n    const x=color===\"b\"?7-file:file, y=color===\"b\"?rank:7-rank;\n    return {x:(x+.5)*100,y:(y+.5)*100};\n  }\n  function clearArrow(){if(overlay)overlay.innerHTML=\"\";}\n  function drawArrow(from,to,color){\n    const a=squarePoint(from,color),b=squarePoint(to,color);\n    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1,ux=dx/len,uy=dy/len;\n    const sx=a.x+ux*7,sy=a.y+uy*7,ex=b.x-ux*13,ey=b.y-uy*13,px=-uy,py=ux,head=5.5;\n    const points=ex+\",\"+ey+\" \"+(ex-ux*head*2+px*head)+\",\"+(ey-uy*head*2+py*head)+\" \"+(ex-ux*head*2-px*head)+\",\"+(ey-uy*head*2-py*head);\n    overlay.innerHTML='<defs><filter id=\"cm-glow\"><feGaussianBlur stdDeviation=\"2.5\" result=\"blur\"/><feMerge><feMergeNode in=\"blur\"/><feMergeNode in=\"SourceGraphic\"/></feMerge></filter></defs>'+\n      '<path d=\"M '+sx+' '+sy+' L '+ex+' '+ey+'\" stroke=\"#b7ff59\" stroke-width=\"3.8\" stroke-linecap=\"round\" opacity=\".96\" filter=\"url(#cm-glow)\"/>'+\n      '<polygon points=\"'+points+'\" fill=\"#d7ff91\" filter=\"url(#cm-glow)\"/>'+\n      '<circle cx=\"'+a.x+'\" cy=\"'+a.y+'\" r=\"5\" fill=\"#b7ff59\" opacity=\".85\"/>'+\n      '<circle cx=\"'+b.x+'\" cy=\"'+b.y+'\" r=\"8\" fill=\"#b7ff59\" fill-opacity=\".2\" stroke=\"#d7ff91\" stroke-width=\"2.5\"/>';\n  }\n  function positionOverlay(){\n    if(!overlay||!board.isConnected)return;\n    if(getComputedStyle(board).position===\"static\")board.style.position=\"relative\";\n    if(overlay.parentElement!==board)board.appendChild(overlay);\n  }\n  function update(){\n    if(closed||thinking)return;\n    const fen=getFen(),playerColor=getPlayerColor();\n    if(!fen||!playerColor){clearArrow();label.firstChild.textContent=\"Waiting for Chess.com bot game state…\";return;}\n    if(fen.split(\" \")[1]!==playerColor){clearArrow();label.firstChild.textContent=\"Waiting for your turn…\";lastFen=fen;return;}\n    if(fen===lastFen&&overlay.childElementCount)return;\n    lastFen=fen;thinking=true;clearArrow();label.firstChild.textContent=\"Stockfish 19 analyzing tactics…\";\n    chooseMove(fen).then(move=>{\n      if(closed)return;\n      if(move&&getFen()===fen){positionOverlay();drawArrow(move.from,move.to,playerColor);label.firstChild.textContent=\"Stockfish 19: \"+move.from+\" → \"+move.to+\" · make the move yourself\";}\n      else if(getFen()===fen){clearArrow();label.firstChild.textContent=\"No suggestion available for this position.\";}\n    }).catch(error=>{if(!closed){console.error(\"[Chess.com Mods] Move Mark error\",error);label.firstChild.textContent=error.message||\"Could not analyze this position.\";}}).finally(()=>{thinking=false;});\n  }\n  function cleanup(){\n    closed=true;if(timer)clearInterval(timer);\n    overlay?.remove();label?.remove();css.remove();\n    if(engine){engine.postMessage(\"quit\");engine.terminate();engine=null;}\n    if(board&&board.style.position===\"relative\")board.style.position=originalPosition;\n    window.__CM_COACH_MARKER__=false;\n  }\n\n  overlay=document.createElementNS(\"http://www.w3.org/2000/svg\",\"svg\");\n  overlay.id=\"cm-coach-marker-svg\";overlay.setAttribute(\"viewBox\",\"0 0 100 100\");overlay.setAttribute(\"preserveAspectRatio\",\"none\");\n  positionOverlay();\n  label=document.createElement(\"div\");label.id=\"cm-coach-marker-label\";\n  const status=document.createElement(\"span\");status.textContent=\"Loading chess rules…\";\n  const close=document.createElement(\"button\");close.type=\"button\";close.textContent=\"Close\";close.addEventListener(\"click\",cleanup);\n  label.append(status,close);document.body.appendChild(label);\n\n  function loadChess(){\n    return new Promise((resolve,reject)=>{\n      if(page.Chess)return resolve();\n      const script=document.createElement(\"script\");\n      script.src=\"https://cdnjs.cloudflare.com/ajax/libs/chess.js/0.10.3/chess.min.js\";\n      script.onload=resolve;script.onerror=()=>reject(new Error(\"Could not load chess.js.\"));\n      document.head.appendChild(script);\n    });\n  }\n  loadChess().then(()=>{\n    if(closed)return;\n    game=new page.Chess();status.textContent=\"Starting Stockfish 19…\";\n    startEngine().then(()=>{if(closed)return;status.textContent=\"Stockfish 19 ready · waiting for your turn\";update();timer=setInterval(update,650);window.addEventListener(\"resize\",positionOverlay);}).catch(error=>{if(!closed){status.textContent=error.message;window.__CM_COACH_MARKER__=false;}});\n  }).catch(error=>{if(!closed){status.textContent=error.message;window.__CM_COACH_MARKER__=false;}});\n})();";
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
    #chess-mods-panel{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:24px;background:rgba(0,0,0,.58);color:#eef3ef;backdrop-filter:blur(9px);opacity:0;visibility:hidden;pointer-events:none;transition:opacity .2s ease,visibility .2s;font:14px/1.5 Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
    #chess-mods-panel.open{opacity:1;visibility:visible;pointer-events:auto;animation:cm-panel-in .22s ease both}
    @keyframes cm-panel-in{from{opacity:0}to{opacity:1}}
    #chess-mods-panel .cm-wrap{width:min(920px,94vw);max-height:min(720px,86vh);overflow:hidden;margin:auto;padding:0;background:linear-gradient(145deg,rgba(37,43,48,.97),rgba(14,18,22,.98));border:1px solid #ffffff28;border-top:2px solid rgba(var(--cm-accent-rgb),.9);border-radius:7px;box-shadow:0 30px 100px #000c,0 0 40px rgba(var(--cm-accent-rgb),.12)}
    #chess-mods-panel .cm-head{display:flex;align-items:center;justify-content:space-between;gap:18px;margin:0;padding:17px 22px;background:linear-gradient(90deg,#303a40,#1b2328);border-bottom:1px solid #ffffff20}
    #chess-mods-panel .cm-brand{display:flex;align-items:center;gap:14px}
    #chess-mods-panel .cm-mark{width:43px;height:43px;display:grid;place-items:center;border-radius:14px;background:linear-gradient(145deg,rgba(var(--cm-accent-rgb),.25),rgba(var(--cm-accent-rgb),.06));border:1px solid rgba(var(--cm-accent-rgb),.38);color:var(--cm-accent-bright);font-size:21px;box-shadow:0 0 25px rgba(var(--cm-accent-rgb),.12)}
    #chess-mods-panel h2{font-size:21px;line-height:1.2;letter-spacing:-.045em;margin:0;color:#f7faf7;font-weight:750}
    #chess-mods-panel .cm-subtitle{color:#8d9a91;font-size:12px;margin-top:4px}
    #chess-mods-panel .cm-active{display:inline-flex;align-items:center;gap:8px;color:#a9d88b;font-size:10px;font-weight:750;letter-spacing:.12em;padding:8px 11px;border:1px solid rgba(var(--cm-accent-rgb),.2);background:rgba(var(--cm-accent-rgb),.07);border-radius:999px}
    #chess-mods-panel .cm-active:before{content:"";width:6px;height:6px;border-radius:50%;background:var(--cm-accent);box-shadow:0 0 10px var(--cm-accent)}
    #chess-mods-panel .cm-head-actions{display:flex;align-items:center;gap:10px}#chess-mods-panel .cm-guide-layout{display:grid;grid-template-columns:190px minmax(0,1fr);min-height:390px;max-height:calc(min(720px,86vh) - 72px)}#chess-mods-panel .cm-blades{padding:15px 10px;background:linear-gradient(180deg,#222c31,#131a1f);border-right:1px solid #ffffff18}#chess-mods-panel .cm-blade{display:flex;align-items:center;gap:10px;width:100%;padding:13px 12px;margin:3px 0;border:1px solid transparent;border-radius:4px;background:transparent;color:#cbd5d9;text-align:left;font-size:13px;font-weight:650;cursor:pointer}#chess-mods-panel .cm-blade:hover{background:#ffffff0c}#chess-mods-panel .cm-blade.active{color:#fff;background:linear-gradient(90deg,rgba(var(--cm-accent-rgb),.28),rgba(var(--cm-accent-rgb),.06));border-color:rgba(var(--cm-accent-rgb),.55);box-shadow:inset 3px 0 var(--cm-accent)}#chess-mods-panel .cm-blade-icon{width:20px;text-align:center;color:var(--cm-accent-bright);font-size:17px}#chess-mods-panel .cm-content{padding:22px;overflow:auto;min-width:0}#chess-mods-panel .cm-page{display:none}#chess-mods-panel .cm-page.active{display:block}#chess-mods-panel .cm-page-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,235px),1fr));gap:13px}#chess-mods-panel .cm-page-title{font-size:18px;font-weight:750;margin:0 0 4px;color:#fff}#chess-mods-panel .cm-page-note{font-size:11px;color:#91a0a7;margin:0 0 17px}#chess-mods-panel .cm-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,245px),1fr));gap:14px}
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
    @media(max-width:600px){#chess-mods-panel{padding:8px}#chess-mods-panel .cm-guide-layout{grid-template-columns:112px minmax(0,1fr)}#chess-mods-panel .cm-blades{padding:10px 5px}#chess-mods-panel .cm-blade{padding:11px 6px;font-size:11px;gap:5px}#chess-mods-panel .cm-content{padding:13px}#chess-mods-panel .cm-head{align-items:center;padding:13px}#chess-mods-panel .cm-active{font-size:9px;padding:7px 9px}}

    /* Classic Xbox 360 Blades-inspired Chess Menu */
    #chess-mods-panel{background:radial-gradient(ellipse at 50% 8%,#164b78aa 0%,#071a2dcc 58%,#020914ed 100%);backdrop-filter:blur(5px)}
    #chess-mods-panel .cm-wrap{width:min(980px,95vw);max-height:min(730px,90vh);background:linear-gradient(155deg,#d9e7ed 0%,#7da9c2 18%,#244f70 42%,#071b31 100%);border:2px solid #a9d7ed;border-radius:9px;box-shadow:0 28px 90px #000d,0 0 0 1px #ffffff55,inset 0 1px #fff; color:#f5fbff}
    #chess-mods-panel .cm-head{min-height:78px;padding:16px 24px;background:linear-gradient(180deg,#e9f5fa 0%,#8ebbd2 22%,#376d91 58%,#123653 100%);border-bottom:2px solid #b9e5f5;box-shadow:inset 0 1px #fff9}
    #chess-mods-panel .cm-mark{border-radius:4px;background:linear-gradient(145deg,#b6e3f5,#397da6);border:1px solid #d9f5ff;color:#fff;text-shadow:0 2px 4px #123;box-shadow:inset 0 1px #fff9,0 2px 8px #001a}
    #chess-mods-panel h2{font-size:25px;letter-spacing:.02em;text-transform:uppercase;text-shadow:0 2px 3px #09253c}
    #chess-mods-panel .cm-subtitle{color:#d9edf7;font-size:12px;text-shadow:0 1px 2px #123}
    #chess-mods-panel .cm-active{color:#eaffb7;background:linear-gradient(#497d22aa,#23480eaa);border:1px solid #b4e879;border-radius:3px}
    #chess-mods-panel .cm-guide-layout{display:flex;flex-direction:column;min-height:430px;max-height:calc(min(730px,90vh) - 82px);background:linear-gradient(145deg,#c6dce8 0%,#719bb5 28%,#244e70 60%,#102c49 100%)}
    #chess-mods-panel .cm-blades{display:flex;flex-direction:row;align-items:stretch;gap:2px;padding:0 15px;background:linear-gradient(180deg,#173c5b,#09243d);border-right:0;border-bottom:2px solid #b9dff0;overflow-x:auto}
    #chess-mods-panel .cm-blade{position:relative;flex:1 0 112px;justify-content:center;min-height:58px;margin:0;padding:10px 14px;border:1px solid #8cb9d0;border-top:0;border-radius:0 0 9px 9px;background:linear-gradient(180deg,#7faec8 0%,#39789e 42%,#17466a 100%);color:#edfaff;text-align:center;text-shadow:0 1px 2px #09283d;font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;box-shadow:inset 0 1px #ffffff9c,0 2px 5px #001a;clip-path:polygon(0 0,100% 0,94% 100%,6% 100%)}
    #chess-mods-panel .cm-blade:hover{background:linear-gradient(180deg,#b2d9e9,#4d91b4 55%,#225779)}
    #chess-mods-panel .cm-blade.active{z-index:1;color:#fff;background:linear-gradient(180deg,#d9f3ff 0%,#83c8e8 24%,#3288ba 60%,#14527f 100%);border-color:#e5faff;box-shadow:inset 0 1px #fff,0 0 14px #8ddcff88,0 2px 7px #001b}
    #chess-mods-panel .cm-blade-icon{width:auto;color:#e7f8ff;font-size:18px;text-shadow:0 1px 3px #123}
    #chess-mods-panel .cm-content{flex:1;padding:24px 26px;overflow:auto;background:linear-gradient(135deg,#d4e5ed22,#061b3155)}
    #chess-mods-panel .cm-page-title{font-size:21px;color:#fff;text-transform:uppercase;letter-spacing:.07em;text-shadow:0 2px 4px #06243d}
    #chess-mods-panel .cm-page-note{color:#e0f1f8;font-size:12px;text-shadow:0 1px 2px #09243d}
    #chess-mods-panel .cm-card{min-height:145px;padding:18px;border-radius:5px;background:linear-gradient(145deg,#e4f1f7ee,#9dbfd1ee 45%,#527f9aee);border:1px solid #e2f7ff;box-shadow:inset 0 1px #fff,0 4px 12px #001b}
    #chess-mods-panel .cm-card:before{height:3px;background:linear-gradient(90deg,#e7f9ff,#ffffff,#6cc9f4)}
    #chess-mods-panel .cm-card:hover{transform:translateY(-2px);background:linear-gradient(145deg,#f3fbff,#b4d5e5 48%,#6b9bb5);border-color:#fff;box-shadow:0 7px 18px #001b}
    #chess-mods-panel .cm-card strong{color:#102f46;font-size:15px;text-shadow:0 1px #fff8}
    #chess-mods-panel .cm-muted{color:#24465c;font-size:12px}
    #chess-mods-panel label{color:#173b53}
    #chess-mods-panel select{background:linear-gradient(#f6fcff,#c5deea);color:#15364d;border:1px solid #5885a0;border-radius:3px}
    #chess-mods-panel .cm-action{border:1px solid #bde8fa;border-radius:3px;background:linear-gradient(180deg,#75b4d5,#28658d);color:#fff;text-shadow:0 1px 2px #123;box-shadow:inset 0 1px #ffffffaa,0 2px 4px #0018}
    #chess-mods-panel .cm-action:hover{background:linear-gradient(180deg,#a6d9ef,#3a83ad);border-color:#fff}
    #chess-mods-panel a{color:#07517c!important}
    #chess-mods-panel #cm-guide-close{font-size:15px}
    @media(max-width:600px){#chess-mods-panel .cm-blades{padding:0 5px}#chess-mods-panel .cm-blade{flex-basis:88px;min-height:52px;padding:8px 5px;font-size:10px}#chess-mods-panel .cm-content{padding:14px}}

    @media(prefers-reduced-motion:reduce){#chess-mods-panel,#chess-mods-panel *,#chess-mods-trigger{animation:none!important;transition:none!important}}
  `;


  const majorCss=`
  #chess-mods-panel{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:18px;background:rgba(3,8,18,.78);backdrop-filter:blur(18px);opacity:0;visibility:hidden;pointer-events:none;transition:opacity .2s,visibility .2s;font:14px/1.5 Inter,system-ui,sans-serif;color:#eef6ff}
  #chess-mods-panel.open{opacity:1;visibility:visible;pointer-events:auto}
  #chess-mods-panel .cm-wrap{width:min(1050px,96vw);height:min(760px,92vh);display:flex;flex-direction:column;overflow:hidden;border:1px solid #ffffff20;border-radius:22px;background:linear-gradient(145deg,#121d31,#09111f 70%);box-shadow:0 30px 100px #000c,0 0 55px #267ed522}
  #chess-mods-panel .cm-head{flex:none;display:flex;justify-content:space-between;align-items:center;padding:18px 24px;background:linear-gradient(110deg,#1c3455,#101b30);border-bottom:1px solid #ffffff18}
  #chess-mods-panel .cm-brand{display:flex;align-items:center;gap:13px}#chess-mods-panel .cm-mark{width:44px;height:44px;border-radius:14px;background:linear-gradient(145deg,#45b9ed,#2464b7);display:grid;place-items:center;color:white;font-size:25px}
  #chess-mods-panel h2{margin:0;color:#f4f9ff;font-size:20px;letter-spacing:.08em}#chess-mods-panel h2 small{color:#63cafa;font-size:11px}#chess-mods-panel .cm-subtitle{color:#91a9c4;font-size:12px}
  #chess-mods-panel .cm-head-actions{display:flex;align-items:center;gap:12px}#chess-mods-panel .cm-active{color:#8de7bd;font-size:10px;font-weight:800;letter-spacing:.12em}
  #chess-mods-panel .cm-blades{display:flex;gap:7px;padding:12px 20px;background:#0b1627;border-bottom:1px solid #ffffff12;overflow:auto}
  #chess-mods-panel .cm-blade{flex:0 0 auto;border:1px solid transparent;border-radius:10px;padding:10px 15px;background:transparent;color:#8fa7c1;font-size:11px;font-weight:800;letter-spacing:.08em;cursor:pointer}
  #chess-mods-panel .cm-blade.active{color:#eaf8ff;background:#1c3e61;border-color:#3a91c5;box-shadow:inset 0 0 18px #3c9dd522}
  #chess-mods-panel .cm-content{flex:1;min-height:0;overflow:auto;padding:22px 24px;background:radial-gradient(ellipse at 80% 0%,#1b3d5c55,transparent 55%)}
  #chess-mods-panel .cm-page{display:none}#chess-mods-panel .cm-page.active{display:block}
  #chess-mods-panel .cm-page h3{font-size:22px;color:#f5f9ff;margin:5px 0 18px}
  #chess-mods-panel .cm-eyebrow{font-size:9px;font-weight:900;letter-spacing:.2em;color:#5cc5f4}
  #chess-mods-panel .cm-hero{display:flex;justify-content:space-between;align-items:center;gap:20px;padding:27px;border:1px solid #ffffff17;border-radius:18px;background:linear-gradient(115deg,#17395c,#15243c 70%);min-height:150px}
  #chess-mods-panel .cm-hero h3{font-size:30px;margin:7px 0;color:white}#chess-mods-panel .cm-hero p{margin:0;color:#a9bed4;max-width:480px}
  #chess-mods-panel .cm-hero-mark{font-size:72px;color:#62c9f5;text-shadow:0 0 35px #36a7ed66}
  #chess-mods-panel .cm-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:16px 0}
  #chess-mods-panel .cm-stats div{padding:16px;border-radius:13px;background:#ffffff08;border:1px solid #ffffff12;display:flex;flex-direction:column}
  #chess-mods-panel .cm-stats b{font-size:23px;color:#eaf7ff}.cm-stats span{font-size:9px;color:#829bb5;letter-spacing:.1em}
  #chess-mods-panel .cm-home-actions,.cm-inline-actions{display:flex;gap:9px;flex-wrap:wrap}
  #chess-mods-panel .cm-page-heading{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
  #chess-mods-panel #cm-feature-search{max-width:230px;width:100%;padding:10px 12px;border:1px solid #ffffff20;border-radius:10px;background:#0b1728;color:white}
  #chess-mods-panel .cm-feature-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,225px),1fr));gap:12px}
  #chess-mods-panel .cm-feature-card{min-width:0;padding:16px;border:1px solid #ffffff14;border-radius:15px;background:linear-gradient(145deg,#192a40,#111d2e);box-shadow:inset 0 1px #ffffff08;transition:transform .18s,border-color .18s}
  #chess-mods-panel .cm-feature-card:hover{transform:translateY(-2px);border-color:#4b9dca88}
  #chess-mods-panel .cm-feature-top{display:flex;justify-content:space-between;align-items:center;margin-bottom:11px}
  #chess-mods-panel .cm-feature-icon{font-size:20px;color:#67c9f4}#chess-mods-panel .cm-feature-state{font-size:8px;font-weight:900;letter-spacing:.12em;color:#78d9ad}
  #chess-mods-panel .cm-feature-card strong{display:block;color:#f0f6ff;font-size:14px;margin-bottom:5px}
  #chess-mods-panel .cm-feature-card p{min-height:36px;margin:0 0 12px;color:#91a7bf;font-size:11px;line-height:1.5}
  #chess-mods-panel .cm-toggle{display:flex;align-items:center;justify-content:space-between;gap:12px;color:#d5e4f4;font-size:11px}
  #chess-mods-panel input[type=checkbox]{appearance:none;width:36px;height:20px;flex:0 0 36px;border-radius:20px;background:#42536a;position:relative;cursor:pointer}
  #chess-mods-panel input[type=checkbox]:after{content:"";position:absolute;width:14px;height:14px;left:3px;top:3px;border-radius:50%;background:#dce9f5;transition:transform .18s}
  #chess-mods-panel input[type=checkbox]:checked{background:#278fc5}#chess-mods-panel input[type=checkbox]:checked:after{transform:translateX(16px)}
  #chess-mods-panel select{width:100%;margin-top:8px;padding:9px 10px;border-radius:9px;border:1px solid #ffffff20;background:#0c1b2d;color:#e7f4ff;font-size:11px}
  #chess-mods-panel .cm-action{border:1px solid #3c9ed1;background:linear-gradient(180deg,#267eae,#18527d);color:white;border-radius:9px;padding:9px 12px;font-size:11px;font-weight:750;cursor:pointer;margin-top:8px}
  #chess-mods-panel .cm-action.secondary{background:#ffffff0a;border-color:#ffffff20;color:#b9cce0}
  #chess-mods-panel .cm-feature-card a,#chess-mods-panel .cm-foot a{color:#6ecdf4;text-decoration:none;font-size:11px}
  #chess-mods-panel .cm-existing{margin-top:13px}
  #chess-mods-panel .cm-foot{flex:none;display:flex;justify-content:space-between;gap:10px;padding:11px 20px;background:#091321;border-top:1px solid #ffffff12;color:#7189a2;font-size:9px}
  #chess-mods-panel .cm-legacy-grid{margin-top:14px}
  #chess-mods-panel .cm-page[data-page="tools"] .cm-feature-grid{display:grid!important;visibility:visible!important;opacity:1!important;min-height:1px}
  #chess-mods-panel .cm-feature-grid{display:grid!important;visibility:visible!important;opacity:1!important;min-height:1px}
  #chess-mods-panel .cm-feature-grid>.cm-feature-card{display:block!important;visibility:visible!important;opacity:1!important}
  #chess-mods-panel .cm-feature-grid>.cm-feature-card[hidden]{display:none!important}
  #chess-mods-panel .cm-feature-card>*{visibility:visible!important}

  #chess-mods-panel .cm-page[data-page="tools"] .cm-feature-card{display:block!important;visibility:visible!important;opacity:1!important}
  #chess-mods-trigger.cm-floating{position:fixed;z-index:2147483001;top:12px;right:16px}
  #chess-mods-trigger{border-radius:9px!important;background:linear-gradient(120deg,#176b9e,#153a66)!important;border:1px solid #48a9d5!important;color:white!important}
  #chess-mods-panel .cm-wrap[data-layout="compact"]{width:min(760px,95vw)}
  #chess-mods-panel .cm-wrap[data-layout="left"]{margin-left:0;margin-right:auto;width:min(680px,94vw)}
  :root[data-cm-layout="compact"] #chess-mods-panel .cm-feature-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr))}
  :root[data-cm-layout="left"] #chess-mods-panel{place-items:stretch start}
  :root[data-cm-board="midnight"] wc-chess-board,:root[data-cm-board="midnight"] chess-board{filter:brightness(.72) saturate(.8)}
  :root[data-cm-board="forest"] wc-chess-board,:root[data-cm-board="forest"] chess-board{filter:hue-rotate(45deg) saturate(.85)}
  :root[data-cm-board="sand"] wc-chess-board,:root[data-cm-board="sand"] chess-board{filter:sepia(.22) saturate(.9)}
  :root[data-cm-pieces="soft"] wc-chess-board piece,:root[data-cm-pieces="soft"] chess-board piece{filter:drop-shadow(0 1px 1px #0005)}
  :root[data-cm-pieces="mono"] wc-chess-board piece,:root[data-cm-pieces="mono"] chess-board piece{filter:grayscale(1)}
  :root.cm-minimal-menu #chess-mods-trigger{height:27px!important;padding:0 9px!important;font-size:10px!important;opacity:.72}
  :root.cm-focus-mode body>*:not(#chess-mods-panel):not(#chess-mods-trigger){visibility:hidden!important}
  :root.cm-focus-mode wc-chess-board,:root.cm-focus-mode chess-board,:root.cm-focus-mode .board{visibility:visible!important;position:fixed!important;left:50%!important;top:50%!important;right:auto!important;bottom:auto!important;transform:translate(-50%,-50%)!important;width:min(92vmin,720px)!important;height:min(92vmin,720px)!important;max-width:92vw!important;max-height:92vh!important;aspect-ratio:1/1!important;margin:0!important;z-index:2147482999!important}
  :root.cm-focus-mode #chess-mods-trigger{visibility:visible!important}
  :root.cm-focus-mode #chess-mods-panel{visibility:hidden}
  :root.cm-focus-mode #chess-mods-panel.open{visibility:visible}

  :root.cm-x_boardFlip wc-chess-board,:root.cm-x_boardFlip chess-board,:root.cm-x_boardFlip .board{transform:rotate(180deg)!important}
  :root.cm-focus-mode.cm-x_boardFlip wc-chess-board,:root.cm-focus-mode.cm-x_boardFlip chess-board,:root.cm-focus-mode.cm-x_boardFlip .board{transform:translate(-50%,-50%) rotate(180deg)!important}
  :root.cm-x_hideChat [class*="chat" i],:root.cm-x_hideChat [data-cy*="chat" i]{display:none!important}
  :root.cm-x_hideSidebar aside,:root.cm-x_hideSidebar [class*="sidebar" i]{display:none!important}
  :root.cm-x_hideAds [class*="advert" i],:root.cm-x_hideAds [id*="advert" i],:root.cm-x_hideAds iframe[src*="ads" i]{display:none!important}
  :root.cm-x_hideAvatars [class*="avatar" i],:root.cm-x_hideAvatars [data-cy*="avatar" i]{visibility:hidden!important}
  :root.cm-x_hideRatings [class*="rating" i]{visibility:hidden!important}
  :root.cm-x_hideMoveList .notation-vertical-move-list,:root.cm-x_hideMoveList [class*="move-list" i]{display:none!important}
  :root.cm-x_compactMoveList .notation-vertical-move-list *{line-height:1.05!important;padding-top:1px!important;padding-bottom:1px!important}
  :root.cm-x_highContrast wc-chess-board,:root.cm-x_highContrast chess-board{filter:contrast(1.3)!important}
  :root.cm-x_colorAssist wc-chess-board,:root.cm-x_colorAssist chess-board{filter:hue-rotate(18deg) saturate(.8)!important}
  :root.cm-x_boardBorder wc-chess-board,:root.cm-x_boardBorder chess-board,:root.cm-x_boardBorder .board{outline:3px solid #5bc7ff!important;outline-offset:4px!important}
  :root.cm-x_boardShadow wc-chess-board,:root.cm-x_boardShadow chess-board,:root.cm-x_boardShadow .board{box-shadow:0 12px 35px #0009!important}
  :root.cm-x_lastMoveGlow wc-chess-board .highlight,:root.cm-x_lastMoveGlow chess-board .highlight{box-shadow:inset 0 0 0 4px #facc15aa!important}
  :root.cm-x_checkGlow wc-chess-board .check,:root.cm-x_checkGlow chess-board .check{filter:brightness(1.4) drop-shadow(0 0 8px #f33)!important}
  :root.cm-x_bigClock [class*="clock" i]{font-size:1.3em!important;font-weight:900!important}
  :root.cm-x_hideTopNav header nav,:root.cm-x_hideTopNav .site-header{display:none!important}
  :root.cm-x_hideFooter footer{display:none!important}
  :root.cm-x_hideNotifications [class*="notification" i],[data-cm-notifications-hidden="true"]{display:none!important}
  :root.cm-x_hideEval [class*="evaluation" i],:root.cm-x_hideEval [class*="eval-bar" i]{display:none!important}
  :root.cm-x_hideOpening [class*="opening-name" i]{display:none!important}
  :root.cm-x_reduceMotion *{animation-duration:.001ms!important;transition-duration:.001ms!important;scroll-behavior:auto!important}
  :root.cm-x_dimBackground body{background:#080d16!important}
  :root.cm-x_hideFriends [class*="friend" i]{display:none!important}
  :root.cm-x_hideChallenges [class*="challenge" i]{display:none!important}
  :root.cm-x_focusClock [class*="clock" i].clock-player-turn{outline:3px solid #5bc7ff!important;box-shadow:0 0 18px #5bc7ff88!important}

    @media(max-width:620px){#chess-mods-panel{padding:5px}#chess-mods-panel .cm-wrap{width:100%;height:96vh;border-radius:14px}#chess-mods-panel .cm-head{padding:13px}#chess-mods-panel .cm-content{padding:15px}#chess-mods-panel .cm-hero{padding:18px}#chess-mods-panel .cm-hero h3{font-size:23px}#chess-mods-panel .cm-hero-mark{font-size:48px}#chess-mods-panel .cm-foot{font-size:8px;flex-wrap:wrap}}
  `;
  const majorStyle=document.createElement("style");majorStyle.textContent=majorCss;document.head.appendChild(majorStyle);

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

  const featureDefaults = {
    focus:false, autoGame:false, minimal:false, customLayout:"wide",
    boardStyle:"classic", pieceStyle:"classic", moveSounds:false, boardEffects:true,
    coordinates:true, gameHud:true, themeLibrary:"ocean", positionTrainer:false,
    historyPlus:true, modProfiles:true,
    x_boardFlip:false,x_hideChat:false,x_hideSidebar:false,x_hideAds:false,x_hideAvatars:false,
    x_hideRatings:false,x_hideMoveList:false,x_compactMoveList:false,x_highContrast:false,x_colorAssist:false,
    x_boardBorder:false,x_boardShadow:false,x_lastMoveGlow:false,x_checkGlow:false,x_bigClock:false,
    x_hideTopNav:false,x_hideFooter:false,x_hideNotifications:false,x_hideEval:false,x_hideOpening:false,
    x_reduceMotion:false,x_dimBackground:false,x_hideFriends:false,x_hideChallenges:false,x_focusClock:false,
    x3_hide_event_banners:false,x3_hide_cookie_banner:false,x3_hide_app_install_banner:false,x3_hide_video_panels:false,x3_hide_commentary:false,x3_hide_opening_explorer:false,x3_hide_analysis_panel:false,x3_hide_game_review_panel:false,x3_hide_puzzle_panel:false,x3_hide_coach_marks:false,x3_hide_tooltips:false,x3_hide_popovers:false,x3_hide_chat_timestamps:false,x3_hide_chat_reactions:false,x3_compact_game_header:false,x3_compact_player_panels:false,x3_compact_buttons:false,x3_compact_cards:false,x3_compact_chat:false,x3_compact_sidebar:false,x3_compact_move_rows:false,x3_compact_notifications:false,x3_compact_dialogs:false,x3_compact_menus:false,x3_large_player_names:false,x3_large_move_notation:false,x3_large_captured_pieces:false,x3_large_buttons:false,x3_large_chat_text:false,x3_large_notifications:false,x3_large_dialog_text:false,x3_large_board_coordinates:false,x3_large_opening_label:false,x3_large_clock_digits:false,x3_dim_side_panels:false,x3_dim_player_panels:false,x3_dim_chat_panel:false,x3_dim_move_list:false,x3_dim_header:false,x3_dim_footer:false,x3_dim_ads:false,x3_dim_notifications:false,x3_blur_background_panels:false,x3_blur_player_avatars:false,x3_blur_chat_avatars:false,x3_board_hover_highlight:false,x3_board_active_outline:false,x3_board_pointer_cursor:false,x3_board_disable_selection:false,x3_board_disable_drag_image:false,x3_soft_interface_borders:false,x3_sharper_interface_text:false,x3_calm_interface_colors:false,x3_warm_interface_colors:false,x3_cool_interface_colors:false,x3_transparent_side_panels:false,x3_transparent_header:false,x3_transparent_chat:false,x3_no_button_animations:false,x3_no_hover_effects:false,x3_no_image_animations:false
  };
  let features={...featureDefaults};
  try{features={...featureDefaults,...JSON.parse(localStorage.getItem("cm-major-features-v1")||"{}")};}catch{}
  for(const key of ["x3_board_zoom_in","x3_board_zoom_out","x3_board_rounded_corners","x3_board_grayscale","x3_board_warm_tone","x3_board_cool_tone","x3_board_soft_focus","x3_board_edge_glow","x3_board_matte_finish","x3_board_pixel_grid","x3_piece_drop_shadow","x3_piece_brightness","x3_piece_contrast","x3_piece_saturation","x3_piece_grayscale","x3_piece_outline","x3_piece_glow","x3_piece_smoothness","x3_piece_transparency","x3_piece_scale","x3_hide_game_sidebar","x3_hide_game_header","x3_hide_bottom_bar","x3_hide_player_names","x3_hide_country_flags","x3_hide_captured_pieces","x3_hide_game_controls","x3_hide_spectator_count","x3_hide_rating_change","x3_hide_tournament_info","x3_hide_social_buttons","x3_hide_shop_promos","x3_hide_membership_promos","x3_hide_daily_puzzle_promo","x3_hide_lessons_promo"]) delete features[key];
  const saveFeatures=()=>localStorage.setItem("cm-major-features-v1",JSON.stringify(features));
  let autoGameTimer=0, lastAutoGameKey="";
  const extendedFeatureStyle=document.createElement("style");
  extendedFeatureStyle.id="cm-extended-feature-styles";
  extendedFeatureStyle.textContent="html.cm-x3_hide_event_banners [class*=event]{display:none!important}\nhtml.cm-x3_hide_cookie_banner [class*=cookie]{display:none!important}\nhtml.cm-x3_hide_app_install_banner [class*=panel], [class*=card]{display:none!important}\nhtml.cm-x3_hide_video_panels [class*=video]{display:none!important}\nhtml.cm-x3_hide_commentary [class*=commentary]{display:none!important}\nhtml.cm-x3_hide_opening_explorer [class*=opening]{display:none!important}\nhtml.cm-x3_hide_analysis_panel [class*=analysis]{display:none!important}\nhtml.cm-x3_hide_game_review_panel [class*=review]{display:none!important}\nhtml.cm-x3_hide_puzzle_panel [class*=puzzle]{display:none!important}\nhtml.cm-x3_hide_coach_marks [class*=panel], [class*=card]{display:none!important}\nhtml.cm-x3_hide_tooltips [role=tooltip]{display:none!important}\nhtml.cm-x3_hide_popovers [class*=popover]{display:none!important}\nhtml.cm-x3_hide_chat_timestamps [class*=chat]{display:none!important}\nhtml.cm-x3_hide_chat_reactions [class*=chat]{display:none!important}\nhtml.cm-x3_compact_game_header header{padding:4px!important;gap:4px!important}\nhtml.cm-x3_compact_player_panels [class*=player]{padding:4px!important;gap:4px!important}\nhtml.cm-x3_compact_buttons button{padding:4px!important;gap:4px!important}\nhtml.cm-x3_compact_cards [class*=panel], [class*=card]{padding:4px!important;gap:4px!important}\nhtml.cm-x3_compact_chat [class*=chat]{padding:4px!important;gap:4px!important}\nhtml.cm-x3_compact_sidebar [class*=sidebar], .sidebar{padding:4px!important;gap:4px!important}\nhtml.cm-x3_compact_move_rows [class*=move-list], [class*=notation]{padding:4px!important;gap:4px!important}\nhtml.cm-x3_compact_notifications [class*=notification]{padding:4px!important;gap:4px!important}\nhtml.cm-x3_compact_dialogs [role=dialog]{padding:4px!important;gap:4px!important}\nhtml.cm-x3_compact_menus [class*=panel], [class*=card]{padding:4px!important;gap:4px!important}\nhtml.cm-x3_large_player_names [class*=player]{font-size:1.12em!important}\nhtml.cm-x3_large_move_notation [class*=move-list], [class*=notation]{font-size:1.12em!important}\nhtml.cm-x3_large_captured_pieces [class*=captured]{font-size:1.12em!important}\nhtml.cm-x3_large_buttons button{font-size:1.12em!important}\nhtml.cm-x3_large_chat_text [class*=chat]{font-size:1.12em!important}\nhtml.cm-x3_large_notifications [class*=notification]{font-size:1.12em!important}\nhtml.cm-x3_large_dialog_text [role=dialog]{font-size:1.12em!important}\nhtml.cm-x3_large_board_coordinates [class*=panel], [class*=card]{font-size:1.12em!important}\nhtml.cm-x3_large_opening_label [class*=opening]{font-size:1.12em!important}\nhtml.cm-x3_large_clock_digits [class*=clock]{font-size:1.12em!important}\nhtml.cm-x3_dim_side_panels [class*=panel], [class*=card]{opacity:.42!important}\nhtml.cm-x3_dim_player_panels [class*=player]{opacity:.42!important}\nhtml.cm-x3_dim_chat_panel [class*=chat]{opacity:.42!important}\nhtml.cm-x3_dim_move_list [class*=move-list], [class*=notation]{opacity:.42!important}\nhtml.cm-x3_dim_header header{opacity:.42!important}\nhtml.cm-x3_dim_footer footer{opacity:.42!important}\nhtml.cm-x3_dim_ads [class*=ad]{opacity:.42!important}\nhtml.cm-x3_dim_notifications [class*=notification]{opacity:.42!important}\nhtml.cm-x3_blur_background_panels [class*=panel], [class*=card]{filter:blur(1.5px)!important}\nhtml.cm-x3_blur_player_avatars [class*=player]{filter:blur(1.5px)!important}\nhtml.cm-x3_blur_chat_avatars [class*=chat]{filter:blur(1.5px)!important}\nhtml.cm-x3_board_hover_highlight wc-chess-board, chess-board{outline:2px solid rgba(80,180,255,.45)!important}\nhtml.cm-x3_board_active_outline wc-chess-board, chess-board{outline:2px solid rgba(80,180,255,.45)!important}\nhtml.cm-x3_board_pointer_cursor wc-chess-board, chess-board{outline:2px solid rgba(80,180,255,.45)!important}\nhtml.cm-x3_board_disable_selection wc-chess-board, chess-board{outline:2px solid rgba(80,180,255,.45)!important}\nhtml.cm-x3_board_disable_drag_image wc-chess-board, chess-board{outline:2px solid rgba(80,180,255,.45)!important}\nhtml.cm-x3_soft_interface_borders [class*=panel], [class*=card]{border-color:rgba(130,180,220,.35)!important}\nhtml.cm-x3_sharper_interface_text [class*=panel], [class*=card]{text-shadow:0 0 .01px currentColor!important}\nhtml.cm-x3_calm_interface_colors [class*=panel], [class*=card]{filter:saturate(.78)!important}\nhtml.cm-x3_warm_interface_colors [class*=panel], [class*=card]{filter:sepia(.12)!important}\nhtml.cm-x3_cool_interface_colors [class*=panel], [class*=card]{filter:hue-rotate(8deg)!important}\nhtml.cm-x3_transparent_side_panels [class*=panel], [class*=card]{background:rgba(20,25,30,.45)!important;backdrop-filter:blur(12px)!important}\nhtml.cm-x3_transparent_header header{background:rgba(20,25,30,.45)!important;backdrop-filter:blur(12px)!important}\nhtml.cm-x3_transparent_chat [class*=chat]{background:rgba(20,25,30,.45)!important;backdrop-filter:blur(12px)!important}\nhtml.cm-x3_no_button_animations button{animation:none!important;transition:none!important}\nhtml.cm-x3_no_hover_effects [class*=panel], [class*=card]{animation:none!important;transition:none!important}\nhtml.cm-x3_no_image_animations [class*=panel], [class*=card]{animation:none!important;transition:none!important}";
  extendedFeatureStyle.textContent+="\nhtml.cm-mod-flip wc-chess-board,html.cm-mod-flip chess-board{rotate:180deg!important}\nhtml.cm-mod-hide-chat [class*=\"chat\" i],html.cm-mod-hide-chat [data-cy*=\"chat\" i]{display:none!important}\nhtml.cm-mod-hide-sidebar aside,html.cm-mod-hide-sidebar [class*=\"sidebar\" i]{display:none!important}\nhtml.cm-mod-hide-ads [class*=\"advert\" i],html.cm-mod-hide-ads [id*=\"advert\" i],html.cm-mod-hide-ads iframe[src*=\"ads\" i]{display:none!important}\nhtml.cm-mod-hide-navigation header nav,html.cm-mod-hide-navigation .site-header{display:none!important}\nhtml.cm-mod-hide-footer footer{display:none!important}\nhtml.cm-mod-last-move wc-chess-board .highlight,html.cm-mod-last-move chess-board .highlight{box-shadow:inset 0 0 0 4px #facc15aa!important}\nhtml.cm-mod-check-highlight wc-chess-board .check,html.cm-mod-check-highlight chess-board .check{filter:brightness(1.5) drop-shadow(0 0 9px #f33)!important}\nhtml.cm-mod-clock-focus [class*=\"clock\" i].clock-player-turn{outline:3px solid #5bc7ff!important;box-shadow:0 0 18px #5bc7ff88!important}\nhtml.cm-mod-compact-moves .notation-vertical-move-list *{line-height:1.05!important;padding-top:1px!important;padding-bottom:1px!important}\nhtml.cm-mod-reduced-motion *,html.cm-mod-reduced-motion *:before,html.cm-mod-reduced-motion *:after{animation-duration:.001ms!important;transition-duration:.001ms!important;scroll-behavior:auto!important}\nhtml.cm-mod-zoom wc-chess-board,html.cm-mod-zoom chess-board{scale:var(--cm-mod-zoom,1)!important;transform-origin:center!important}\n";
  document.head.appendChild(extendedFeatureStyle);
  function applyFeatures(){
    document.documentElement.classList.toggle("cm-focus-mode",!!features.focus);
    document.documentElement.classList.toggle("cm-minimal-menu",!!features.minimal);
    document.documentElement.dataset.cmBoard=features.boardStyle;
    document.documentElement.dataset.cmPieces=features.pieceStyle;
    document.documentElement.dataset.cmLayout=features.customLayout;
    document.documentElement.dataset.cmTheme=features.themeLibrary==="classic"?"blue":features.themeLibrary==="violet"?"purple":features.themeLibrary==="ember"?"orange":"blue";
    Object.keys(features).filter(k=>k.startsWith("x_")).forEach(k=>document.documentElement.classList.toggle("cm-"+k,!!features[k]));
  }
  function featureCard(id,title,description,control){
    return '<article class="cm-feature-card"><div class="cm-feature-top"><span class="cm-feature-icon">'+({focus:"◉",autoGame:"↻",minimal:"▱",customLayout:"▣",boardStyle:"▦",pieceStyle:"♞",moveSounds:"♫",boardEffects:"✧",coordinates:"⌗",gameHud:"◷",themeLibrary:"◈",positionTrainer:"♟",historyPlus:"▤",modProfiles:"▣"}[id]||"✦")+'</span><span class="cm-feature-state" id="state-'+id+'">READY</span></div><strong>'+title+'</strong><p>'+description+'</p>'+control+'</article>';
  }
  function toggleControl(id,label){return '<button type="button" class="cm-action cm-feature-toggle" id="feature-'+id+'" aria-pressed="false">'+label+'</button>';}
  function buildPanel() {
    const panel=document.createElement("section");panel.id="chess-mods-panel";
    panel.innerHTML=`
      <div class="cm-wrap">
        <header class="cm-head"><div class="cm-brand"><div class="cm-mark">♞</div><div><h2>CHESS MENU <small>2.0</small></h2><div class="cm-subtitle">A better Chess.com experience</div></div></div><div class="cm-head-actions"><span class="cm-active">● READY</span><button class="cm-action" id="cm-guide-close" aria-label="Close menu">✕</button></div></header>
        <div class="cm-guide-layout">
        <nav class="cm-blades" aria-label="Menu sections">
          <button class="cm-blade active" data-page="home">⌂ HOME</button><button class="cm-blade" data-page="mods">✦ MODS</button><button class="cm-blade" data-page="appearance">◈ APPEARANCE</button><button class="cm-blade" data-page="tools">⚙ TOOLS</button>
        </nav>
        <main class="cm-content">
          <section class="cm-page active" data-page="home"><div class="cm-hero"><div><span class="cm-eyebrow">CONTROL CENTER</span><h3>Make chess yours.</h3><p>Customize your board, simplify the screen, and add useful quality-of-life tools.</p></div><div class="cm-hero-mark">♞</div></div><div class="cm-stats"><div><b id="cm-enabled-count">0</b><span>FEATURES ENABLED</span></div><div><b>2.0</b><span>MENU VERSION</span></div><div><b>35</b><span>NEW MODS</span></div></div><div class="cm-home-actions"><button class="cm-action" data-jump="mods">Explore all features →</button><button class="cm-action secondary" id="cm-reset-all">Reset preferences</button></div></section>
          <section class="cm-page" data-page="mods"><div class="cm-page-heading"><div><span class="cm-eyebrow">YOUR TOOLKIT</span><h3>Mods & features</h3></div><input id="cm-feature-search" placeholder="Search features…" aria-label="Search features"></div><div class="cm-feature-grid" id="cm-feature-grid"></div></section>
          <section class="cm-page" data-page="appearance"><span class="cm-eyebrow">MAKE IT YOURS</span><h3>Appearance</h3><div class="cm-feature-grid" id="cm-appearance-grid"></div><div class="cm-card cm-existing"><strong>Deltarune — Dark World</strong><p>Board atmosphere and custom pieces.</p><label class="cm-toggle">Enable theme <input id="cm-theme" type="checkbox"></label></div></section>
          <section class="cm-page" data-page="tools"><span class="cm-eyebrow">EXTRAS</span><h3>Built-in tools</h3><div class="cm-feature-grid" id="cm-tools-grid"></div><div class="cm-feature-grid cm-legacy-grid">
            <article class="cm-feature-card"><span class="cm-feature-icon">♥</span><strong>Seven Pawns</strong><p>Double Heartbeat Finale animation.</p><label class="cm-toggle">Enable animation <input id="cm-seven" type="checkbox"></label><select id="cm-timing"><option value="start">At game start</option><option value="end">At game end</option><option value="both">At start and end</option><option value="manual">Manual only</option></select><button class="cm-action" id="cm-replay">▶ Play now</button></article>
            <article class="cm-feature-card"><span class="cm-feature-icon">♟</span><strong>Move Mark</strong><p>Bot-game-only move suggestion arrow. You make every move yourself.</p><button class="cm-action" id="cm-coach-marker">Launch Move Mark</button></article>
            <article class="cm-feature-card"><span class="cm-feature-icon">⚗</span><strong>Local Engine Test</strong><p>Legal-move sandbox. Never interacts with a live game.</p><button class="cm-action" id="cm-engine-test">Launch test</button></article>
            <article class="cm-feature-card"><span class="cm-feature-icon">▤</span><strong>Module library</strong><p>Browse independently maintained modules.</p><a href="https://github.com/KaiDevious/Chess.com-Mods/tree/main/mods" target="_blank" rel="noopener">Browse modules ↗</a></article>
          </div></section>
        </main>
        </div>
        <footer class="cm-foot"><span>CHESS MENU 2.0</span><span>Settings save automatically on this browser · <a href="https://github.com/KaiDevious/Chess.com-Mods" target="_blank" rel="noopener">GitHub ↗</a></span></footer>
      </div>`;
    const close=()=>{panelOpen=false;panel.classList.remove("open");document.getElementById("chess-mods-trigger")?.setAttribute("aria-expanded","false");};
    panel.querySelector("#cm-guide-close").addEventListener("click",close);
    const pages=[...panel.querySelectorAll(".cm-page")],tabs=[...panel.querySelectorAll(".cm-blade")];
    const showPage=id=>{
      tabs.forEach(button=>{
        const selected=button.dataset.page===id;
        button.classList.toggle("active",selected);
        button.setAttribute("aria-current",selected?"page":"false");
      });
      pages.forEach(page=>{
        const selected=page.dataset.page===id;
        page.classList.toggle("active",selected);
        page.style.setProperty("display",selected?"block":"none","important");
        page.setAttribute("aria-hidden",String(!selected));
      });
    };
    showPage("home");
    tabs.forEach(button=>button.addEventListener("click",event=>{
      event.preventDefault();
      event.stopImmediatePropagation();
      showPage(button.dataset.page);
    },true));
    // Capture section clicks before Chess.com site handlers can interfere.
    panel.addEventListener("click",event=>{
      const tab=event.target.closest(".cm-blade[data-page]");
      const jump=event.target.closest("[data-jump]");
      const target=tab?.dataset.page||jump?.dataset.jump;
      if(target&&pages.some(page=>page.dataset.page===target)){
        event.preventDefault();
        event.stopPropagation();
        showPage(target);
      }
    },true);
    tabs.forEach(b=>b.type="button");
    panel.querySelectorAll("[data-jump]").forEach(b=>b.type="button");
    const entries=[
      ["focus","Focus Mode","Hide distractions and keep the chessboard front and center.",toggleControl("focus","Enable Focus Mode"),"mods"],
      ["autoGame","Auto Game","After a game ends, automatically use Chess.com's visible new-game or rematch control.",toggleControl("autoGame","Enable Auto Game"),"mods"],
      ["minimal","Minimalistic Menu","Collapse Chess Menu into a slim, low-profile control bar.",toggleControl("minimal","Use compact menu"),"mods"],
      ["customLayout","Custom Layout","Choose how the menu is arranged.",'<select id="feature-customLayout"><option value="wide">Wide dashboard</option><option value="compact">Compact cards</option><option value="left">Left-side dock</option></select>',"appearance"],
      ["boardStyle","Board Studio","Choose a board color treatment.",'<select id="feature-boardStyle"><option value="classic">Classic</option><option value="midnight">Midnight</option><option value="forest">Forest</option><option value="sand">Sand</option></select>',"appearance"],
      ["pieceStyle","Piece Studio","Apply a subtle visual treatment to chess pieces.",'<select id="feature-pieceStyle"><option value="classic">Classic</option><option value="soft">Soft contrast</option><option value="mono">Monochrome</option></select>',"appearance"],
      ["moveSounds","Move Sounds","Play a light interface sound when the board is clicked.",toggleControl("moveSounds","Enable move sounds"),"mods"],
      ["boardEffects","Board Effects","Add subtle feedback when interacting with the board.",toggleControl("boardEffects","Enable board effects"),"mods"],
      ["coordinates","Coordinate Plus","Keep board coordinates clearly visible.",toggleControl("coordinates","Show coordinates"),"mods"],
      ["gameHud","Game HUD","Show a compact status strip while playing.",toggleControl("gameHud","Enable game HUD"),"mods"],
      ["themeLibrary","Theme Library","Switch the Chess Menu color palette.",'<select id="feature-themeLibrary"><option value="ocean">Ocean blue</option><option value="violet">Violet</option><option value="ember">Amber</option><option value="classic">Classic blue</option></select>',"appearance"],
      ["positionTrainer","Position Trainer","Open Chess.com practice puzzles in a separate tab.",'<button class="cm-action" id="cm-position-trainer">Open practice</button>',"tools"],
      ["historyPlus","Game History Plus","Copy the current game's PGN when Chess.com exposes it.",'<button class="cm-action" id="cm-copy-pgn">Copy PGN</button>',"tools"],
      ["modProfiles","Mod Profiles","Save or restore a named set of Chess Menu preferences.",'<div class="cm-inline-actions"><button class="cm-action" id="cm-save-profile">Save profile</button><button class="cm-action secondary" id="cm-load-profile">Load profile</button></div>',"tools"]
    ];
    const extraToggleSpecs=[
      ["x3_hide_event_banners","Hide Event Banners","Enable hide event banners display behavior."],
      ["x3_hide_cookie_banner","Hide Cookie Banner","Enable hide cookie banner display behavior."],
      ["x3_hide_app_install_banner","Hide App Install Banner","Enable hide app install banner display behavior."],
      ["x3_hide_video_panels","Hide Video Panels","Enable hide video panels display behavior."],
      ["x3_hide_commentary","Hide Commentary","Enable hide commentary display behavior."],
      ["x3_hide_opening_explorer","Hide Opening Explorer","Enable hide opening explorer display behavior."],
      ["x3_hide_analysis_panel","Hide Analysis Panel","Enable hide analysis panel display behavior."],
      ["x3_hide_game_review_panel","Hide Game Review Panel","Enable hide game review panel display behavior."],
      ["x3_hide_puzzle_panel","Hide Puzzle Panel","Enable hide puzzle panel display behavior."],
      ["x3_hide_coach_marks","Hide Coach Marks","Enable hide coach marks display behavior."],
      ["x3_hide_tooltips","Hide Tooltips","Enable hide tooltips display behavior."],
      ["x3_hide_popovers","Hide Popovers","Enable hide popovers display behavior."],
      ["x3_hide_chat_timestamps","Hide Chat Timestamps","Enable hide chat timestamps display behavior."],
      ["x3_hide_chat_reactions","Hide Chat Reactions","Enable hide chat reactions display behavior."],
      ["x3_compact_game_header","Compact Game Header","Enable compact game header display behavior."],
      ["x3_compact_player_panels","Compact Player Panels","Enable compact player panels display behavior."],
      ["x3_compact_buttons","Compact Buttons","Enable compact buttons display behavior."],
      ["x3_compact_cards","Compact Cards","Enable compact cards display behavior."],
      ["x3_compact_chat","Compact Chat","Enable compact chat display behavior."],
      ["x3_compact_sidebar","Compact Sidebar","Enable compact sidebar display behavior."],
      ["x3_compact_move_rows","Compact Move Rows","Enable compact move rows display behavior."],
      ["x3_compact_notifications","Compact Notifications","Enable compact notifications display behavior."],
      ["x3_compact_dialogs","Compact Dialogs","Enable compact dialogs display behavior."],
      ["x3_compact_menus","Compact Menus","Enable compact menus display behavior."],
      ["x3_large_player_names","Large Player Names","Enable large player names display behavior."],
      ["x3_large_move_notation","Large Move Notation","Enable large move notation display behavior."],
      ["x3_large_captured_pieces","Large Captured Pieces","Enable large captured pieces display behavior."],
      ["x3_large_buttons","Large Buttons","Enable large buttons display behavior."],
      ["x3_large_chat_text","Large Chat Text","Enable large chat text display behavior."],
      ["x3_large_notifications","Large Notifications","Enable large notifications display behavior."],
      ["x3_large_dialog_text","Large Dialog Text","Enable large dialog text display behavior."],
      ["x3_large_board_coordinates","Large Board Coordinates","Enable large board coordinates display behavior."],
      ["x3_large_opening_label","Large Opening Label","Enable large opening label display behavior."],
      ["x3_large_clock_digits","Large Clock Digits","Enable large clock digits display behavior."],
      ["x3_dim_side_panels","Dim Side Panels","Enable dim side panels display behavior."],
      ["x3_dim_player_panels","Dim Player Panels","Enable dim player panels display behavior."],
      ["x3_dim_chat_panel","Dim Chat Panel","Enable dim chat panel display behavior."],
      ["x3_dim_move_list","Dim Move List","Enable dim move list display behavior."],
      ["x3_dim_header","Dim Header","Enable dim header display behavior."],
      ["x3_dim_footer","Dim Footer","Enable dim footer display behavior."],
      ["x3_dim_ads","Dim Ads","Enable dim ads display behavior."],
      ["x3_dim_notifications","Dim Notifications","Enable dim notifications display behavior."],
      ["x3_blur_background_panels","Blur Background Panels","Enable blur background panels display behavior."],
      ["x3_blur_player_avatars","Blur Player Avatars","Enable blur player avatars display behavior."],
      ["x3_blur_chat_avatars","Blur Chat Avatars","Enable blur chat avatars display behavior."],
      ["x3_board_hover_highlight","Board Hover Highlight","Enable board hover highlight display behavior."],
      ["x3_board_active_outline","Board Active Outline","Enable board active outline display behavior."],
      ["x3_board_pointer_cursor","Board Pointer Cursor","Enable board pointer cursor display behavior."],
      ["x3_board_disable_selection","Board Disable Selection","Enable board disable selection display behavior."],
      ["x3_board_disable_drag_image","Board Disable Drag Image","Enable board disable drag image display behavior."],
      ["x3_soft_interface_borders","Soft Interface Borders","Enable soft interface borders display behavior."],
      ["x3_sharper_interface_text","Sharper Interface Text","Enable sharper interface text display behavior."],
      ["x3_calm_interface_colors","Calm Interface Colors","Enable calm interface colors display behavior."],
      ["x3_warm_interface_colors","Warm Interface Colors","Enable warm interface colors display behavior."],
      ["x3_cool_interface_colors","Cool Interface Colors","Enable cool interface colors display behavior."],
      ["x3_transparent_side_panels","Transparent Side Panels","Enable transparent side panels display behavior."],
      ["x3_transparent_header","Transparent Header","Enable transparent header display behavior."],
      ["x3_transparent_chat","Transparent Chat","Enable transparent chat display behavior."],
      ["x3_no_button_animations","No Button Animations","Enable no button animations display behavior."],
      ["x3_no_hover_effects","No Hover Effects","Enable no hover effects display behavior."],
      ["x3_no_image_animations","No Image Animations","Enable no image animations display behavior."],
      ["x_boardFlip","Board Flip","Rotate the board view 180 degrees."],
      ["x_hideChat","Hide Chat","Remove the chat panel from the game layout."],
      ["x_hideSidebar","Hide Sidebar","Hide secondary side panels."],
      ["x_hideAds","Hide Ads","Hide common advertisement containers."],
      ["x_hideAvatars","Hide Player Avatars","Hide player profile pictures around the board."],
      ["x_hideRatings","Hide Ratings","Hide visible player rating labels."],
      ["x_hideMoveList","Hide Move List","Hide the notation and move list."],
      ["x_compactMoveList","Compact Move List","Reduce spacing in the move list."],
      ["x_highContrast","High Contrast","Increase board and interface contrast."],
      ["x_colorAssist","Color Assist","Apply a color-vision-friendly board treatment."],
      ["x_boardBorder","Board Frame","Add a clear frame around the board."],
      ["x_boardShadow","Board Shadow","Add depth around the chessboard."],
      ["x_lastMoveGlow","Last Move Glow","Emphasize the last-move highlight."],
      ["x_checkGlow","Check Alert","Emphasize a checked king square when shown by Chess.com."],
      ["x_bigClock","Larger Clocks","Make game clocks easier to read."],
      ["x_hideTopNav","Hide Top Navigation","Hide the site's top navigation while playing."],
      ["x_hideFooter","Hide Footer","Hide page footers and lower-page clutter."],
      ["x_hideNotifications","Hide Notifications","Hide transient notification banners."],
      ["x_hideEval","Hide Evaluation Bar","Hide the evaluation bar when present."],
      ["x_hideOpening","Hide Opening Name","Hide opening-name labels."],
      ["x_reduceMotion","Reduced Motion","Reduce interface animation and transitions."],
      ["x_dimBackground","Dim Background","Darken the page outside the board."],
      ["x_hideFriends","Hide Friends Panel","Hide friends and online-status panels."],
      ["x_hideChallenges","Hide Challenges","Hide challenge and invite panels."],
      ["x_focusClock","Clock Focus","Highlight the active game clock."]
    ];
    extraToggleSpecs.forEach(([id,title,desc])=>entries.push([id,title,desc,toggleControl(id,"Enable "+title),id==="x_boardFlip"||id==="x_boardBorder"||id==="x_boardShadow"||id==="x_highContrast"||id==="x_colorAssist"||id==="x_lastMoveGlow"||id==="x_checkGlow"||id==="x_bigClock"||id==="x_focusClock"?"appearance":"mods"]));
    const extraActions=[
      ["x_copyFen","Copy Position FEN","Copy the current board position as FEN.","Copy FEN","tools"],
      ["x_copyUrl","Copy Game Link","Copy a link to the current Chess.com page.","Copy Link","tools"],
      ["x_fullscreen","Board Fullscreen","Put the chessboard into browser fullscreen.","Fullscreen","tools"],
      ["x_resetBoard","Reset Board View","Clear Chess Menu board transforms and visual treatments.","Reset View","tools"],
      ["x_findBoard","Find Board","Scroll the page to the chessboard.","Find Board","tools"]
    ];
    extraActions.forEach(([id,title,desc,label,group])=>entries.push([id,title,desc,'<button class="cm-action" id="action-'+id+'">'+label+'</button>',group]));
    const modEntries=[["copy-fen","Copy Position FEN","Copy the current position in FEN format."],["copy-pgn","Copy Game PGN","Copy the current game's PGN when exposed."],["copy-link","Copy Game Link","Copy a link to the current page."],["flip-board","Flip Board","Rotate the board view."],["zoom-in","Board Zoom In","Enlarge the board view."],["zoom-out","Board Zoom Out","Shrink the board view."],["reset-board","Reset Board View","Restore board zoom and visual transforms."],["fullscreen","Board Fullscreen","Open the board in browser fullscreen."],["find-board","Find Board","Scroll the chessboard into view."],["focus-board","Focus Board","Toggle the centered, distraction-free board view."],["hide-chat","Hide Chat","Toggle the chat panel visibility."],["hide-sidebar","Hide Sidebar","Toggle the side panel visibility."],["hide-ads","Hide Advertisements","Hide visible ad containers."],["hide-navigation","Hide Top Navigation","Toggle site navigation visibility."],["hide-footer","Hide Footer","Toggle the page footer visibility."],["last-move","Last Move Highlight","Emphasize last-move squares when available."],["check-highlight","Check Highlight","Emphasize the checked king square when available."],["clock-focus","Clock Focus","Highlight the active player clock."],["compact-moves","Compact Move List","Reduce spacing in move notation."],["coordinates","Board Coordinates","Toggle board coordinate labels."],["move-sounds","Move Sounds","Toggle a short sound on board interaction."],["reduced-motion","Reduced Motion","Reduce interface animations."],["open-analysis","Open Analysis","Open Chess.com analysis."],["open-puzzles","Open Puzzles","Open puzzle training."],["daily-puzzle","Daily Puzzle","Open the daily puzzle."],["puzzle-rush","Puzzle Rush","Open Puzzle Rush."],["lessons","Chess Lessons","Open Chess.com lessons."],["opening-explorer","Opening Explorer","Open the opening explorer."],["game-review","Game Review","Open game review."],["play-computer","Play Computer","Open computer play."],["save-profile","Save Mod Profile","Save current preferences under a name."],["load-profile","Load Mod Profile","Load a saved preference profile."],["export-settings","Export Settings","Copy settings as JSON."],["import-settings","Import Settings","Paste a settings JSON object."],["shortcuts","Keyboard Shortcuts","Show available menu shortcuts."],["move-hints","Move Hints","Highlights the suggested piece and destination in supported training modes."]];
    modEntries.forEach(([id,title,desc])=>entries.push(["mod-"+id,title,desc,'<button type="button" class="cm-action" id="mod-'+id+'">Launch mod</button>',"mods"]));
    const grids={"mods":panel.querySelector("#cm-feature-grid"),"appearance":panel.querySelector("#cm-appearance-grid"),"tools":panel.querySelector("#cm-tools-grid")};
    entries.forEach(([id,title,desc,control,group])=>{const card=document.createElement("article");card.className="cm-feature-card";card.dataset.search=(title+" "+desc).toLowerCase();card.innerHTML='<div class="cm-feature-top"><span class="cm-feature-icon">'+(({focus:"◉",autoGame:"↻",minimal:"▱",customLayout:"▣",boardStyle:"▦",pieceStyle:"♞",moveSounds:"♫",boardEffects:"✧",coordinates:"⌗",gameHud:"◷",themeLibrary:"◈",positionTrainer:"♟",historyPlus:"▤",modProfiles:"▣"}[id])||"✦")+'</span><span class="cm-feature-state" id="state-'+id+'">READY</span></div><strong>'+title+'</strong><p>'+desc+'</p>'+control;grids[group].appendChild(card);});
    const bindToggle=id=>{const el=panel.querySelector("#feature-"+id);if(el){const sync=()=>{const enabled=!!features[id];el.textContent=(enabled?"Disable ":"Enable ")+(entries.find(x=>x[0]===id)?.[1]||id);el.classList.toggle("secondary",!enabled);el.setAttribute("aria-pressed",String(enabled));};sync();el.addEventListener("click",()=>{features[id]=!features[id];saveFeatures();applyFeatures();sync();refreshStates();});}};
    ["focus","autoGame","minimal","moveSounds","boardEffects","coordinates","gameHud",...extraToggleSpecs.map(x=>x[0])].forEach(bindToggle);
    ["customLayout","boardStyle","pieceStyle","themeLibrary"].forEach(id=>{const el=panel.querySelector("#feature-"+id);el.value=features[id];el.addEventListener("change",()=>{features[id]=el.value;saveFeatures();applyFeatures();});});
    function refreshStates(){panel.querySelector("#cm-enabled-count").textContent=Object.entries(features).filter(([k,v])=>typeof v==="boolean"&&v).length;entries.forEach(([id])=>{const state=panel.querySelector("#state-"+id);if(state)state.textContent=(typeof features[id]==="boolean"?features[id]:features[id]!=="classic"&&features[id]!=="wide"?"CUSTOM":"READY");});}
    panel.querySelector("#cm-feature-search").addEventListener("input",e=>{const q=e.target.value.toLowerCase();panel.querySelectorAll("#cm-feature-grid .cm-feature-card").forEach(c=>c.hidden=!c.dataset.search.includes(q));});
    panel.querySelector("#cm-seven").checked=settings.sevenPawns;panel.querySelector("#cm-theme").checked=settings.theme;panel.querySelector("#cm-timing").value=settings.timing;
    panel.querySelector("#cm-seven").addEventListener("change",e=>{settings.sevenPawns=e.target.checked;save();});
    panel.querySelector("#cm-theme").addEventListener("change",e=>{settings.theme=e.target.checked;save();setTheme(settings.theme);});
    panel.querySelector("#cm-timing").addEventListener("change",e=>{settings.timing=e.target.value;save();});
    panel.querySelector("#cm-replay").addEventListener("click",playSevenPawns);
    panel.querySelector("#cm-coach-marker").addEventListener("click",()=>{try{(0,eval)(MOVE_MARK_SOURCE);}catch(e){console.error("[Chess.com Mods] Move Mark failed",e);alert("Move Mark could not start.");}});
    panel.querySelector("#cm-engine-test").addEventListener("click",async()=>{try{(0,eval)(await fetchText("mods/engine-test/local-engine-test.js"));}catch(e){console.error(e);alert("Could not load the local engine test.");}});
    panel.querySelector("#cm-position-trainer").addEventListener("click",()=>window.open("https://www.chess.com/puzzles","_blank","noopener"));
    const copyText=async value=>{try{await navigator.clipboard.writeText(value);alert("Copied to clipboard.");}catch{alert("Clipboard access was blocked by this browser.");}};
    const modClass=(name,button)=>{const on=document.documentElement.classList.toggle("cm-mod-"+name);if(button){button.textContent=on?"Disable mod":"Enable mod";button.classList.toggle("secondary",!on);}return on;};
    const modCopy=async value=>{if(!value){alert("This information is not available on this page.");return;}await copyText(value);};
    const modBoard=()=>gameBoard();
    const modPgn=()=>{const p=document.querySelector("textarea[aria-label*='PGN' i],textarea[class*='pgn' i],.notation-vertical-move-list");return p?.value||p?.innerText||document.querySelector("[data-cy='share-menu']")?.getAttribute("data-pgn")||"";};
    const modHandlers={
      "copy-fen":()=>{const b=modBoard();const f=b?.game?.getFEN?.()||b?.getFEN?.()||b?.game?.fen||b?.getAttribute("fen")||b?.getAttribute("data-fen");modCopy(typeof f==="string"&&f.split(" ").length>=4?f:"");},
      "copy-pgn":()=>modCopy(modPgn()),"copy-link":()=>modCopy(location.href),
      "flip-board":btn=>modClass("flip",btn),
      "zoom-in":()=>{const v=Math.min(1.5,(Number(document.documentElement.dataset.cmModZoom)||1)+.1);document.documentElement.dataset.cmModZoom=String(v);document.documentElement.style.setProperty("--cm-mod-zoom",String(v));document.documentElement.classList.add("cm-mod-zoom");},
      "zoom-out":()=>{const v=Math.max(.6,(Number(document.documentElement.dataset.cmModZoom)||1)-.1);document.documentElement.dataset.cmModZoom=String(v);document.documentElement.style.setProperty("--cm-mod-zoom",String(v));document.documentElement.classList.add("cm-mod-zoom");},
      "reset-board":()=>{document.documentElement.classList.remove("cm-mod-flip","cm-mod-zoom");document.documentElement.dataset.cmModZoom="1";document.documentElement.style.removeProperty("--cm-mod-zoom");},
      "fullscreen":()=>{const b=modBoard();if(!b){alert("Open a game first.");return;}if(document.fullscreenElement)document.exitFullscreen?.();else b.requestFullscreen?.().catch(()=>alert("Fullscreen was blocked."));},
      "find-board":()=>modBoard()?.scrollIntoView({behavior:"smooth",block:"center"})||alert("No board found."),
      "focus-board":()=>{features.focus=!features.focus;saveFeatures();applyFeatures();refreshStates();},
      "hide-chat":btn=>modClass("hide-chat",btn),"hide-sidebar":btn=>modClass("hide-sidebar",btn),"hide-ads":btn=>modClass("hide-ads",btn),"hide-navigation":btn=>modClass("hide-navigation",btn),"hide-footer":btn=>modClass("hide-footer",btn),
      "last-move":btn=>modClass("last-move",btn),"check-highlight":btn=>modClass("check-highlight",btn),"clock-focus":btn=>modClass("clock-focus",btn),"compact-moves":btn=>modClass("compact-moves",btn),"reduced-motion":btn=>modClass("reduced-motion",btn),
      "coordinates":()=>{features.coordinates=!features.coordinates;saveFeatures();applyFeatures();refreshStates();},"move-sounds":()=>{features.moveSounds=!features.moveSounds;saveFeatures();applyFeatures();refreshStates();},
      "open-analysis":()=>window.open("https://www.chess.com/analysis","_blank","noopener"),"open-puzzles":()=>window.open("https://www.chess.com/puzzles","_blank","noopener"),
      "daily-puzzle":()=>window.open("https://www.chess.com/daily-chess-puzzle","_blank","noopener"),"puzzle-rush":()=>window.open("https://www.chess.com/puzzles/rush","_blank","noopener"),
      "lessons":()=>window.open("https://www.chess.com/lessons","_blank","noopener"),"opening-explorer":()=>window.open("https://www.chess.com/openings","_blank","noopener"),
      "game-review":()=>window.open("https://www.chess.com/analysis/game-review","_blank","noopener"),"play-computer":()=>window.open("https://www.chess.com/play/computer","_blank","noopener"),
      "save-profile":()=>{const n=prompt("Name this profile:");if(!n)return;const p=JSON.parse(localStorage.getItem("cm-profiles-v1")||"{}");p[n]=features;localStorage.setItem("cm-profiles-v1",JSON.stringify(p));alert("Profile saved.");},
      "load-profile":()=>{const p=JSON.parse(localStorage.getItem("cm-profiles-v1")||"{}");const names=Object.keys(p);if(!names.length){alert("No saved profiles.");return;}const n=prompt("Profile name:\n"+names.join(", "),names[0]);if(!n||!p[n])return;features={...featureDefaults,...p[n]};saveFeatures();location.reload();},
      "export-settings":()=>modCopy(JSON.stringify({features,settings},null,2)),
      "import-settings":()=>{const raw=prompt("Paste exported settings JSON:");if(!raw)return;try{const d=JSON.parse(raw);if(d.features&&typeof d.features==="object")features={...featureDefaults,...d.features};if(d.settings&&typeof d.settings==="object")settings={...defaults,...d.settings};saveFeatures();save();alert("Imported. Reloading.");location.reload();}catch{alert("Invalid settings JSON.");}},
      "shortcuts":()=>alert("Chess Menu shortcuts:\nA — Toggle menu\nGamepad button 0 — Toggle menu."),
      "move-hints":()=>{
        if(window.__CM_MOVE_HINTS__?.active){window.__CM_MOVE_HINTS__.stop();return;}
        if(document.getElementById("cm-move-hints-warning"))return;
        const warning=document.createElement("div");warning.id="cm-move-hints-warning";
        warning.style.cssText="position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.96);display:grid;place-items:center;padding:24px;color:#fff;font:16px/1.5 system-ui,sans-serif";
        const box=document.createElement("div");box.style.cssText="width:min(620px,94vw);padding:30px;border:2px solid #ef4444;border-radius:16px;background:#171717;box-shadow:0 20px 80px #000";
        const heading=document.createElement("h1");heading.textContent="WARNING";heading.style.cssText="margin:0 0 18px;color:#f87171;font-size:30px";
        const message=document.createElement("p");message.textContent="If you use this Mod in online human matches, you do so entirely at your own risk. Chess Menu is not responsible for account restrictions, suspensions, or permanent bans resulting from your use. You accept full responsibility.";message.style.cssText="font-size:18px;margin:0 0 24px";
        const note=document.createElement("p");note.textContent="Move Hints is restricted to computer/bot games, puzzles, and lessons. It will not run in human-vs-human games.";note.style.cssText="color:#fca5a5;margin:0 0 24px";
        const actions=document.createElement("div");actions.style.cssText="display:flex;gap:12px;justify-content:flex-end;flex-wrap:wrap";
        const off=document.createElement("button");off.type="button";off.textContent="Turn Off";off.style.cssText="padding:12px 20px;border:1px solid #666;border-radius:9px;background:#292929;color:#fff;font-weight:700;cursor:pointer";off.addEventListener("click",()=>warning.remove());
        const go=document.createElement("button");go.type="button";go.textContent="Continue";go.style.cssText="padding:12px 20px;border:0;border-radius:9px;background:#2563eb;color:#fff;font-weight:700;cursor:pointer";
        go.addEventListener("click",async()=>{
          warning.remove();
          const path=location.pathname;
          const bot=/^\/play\/(computer|bot)(\/|$)/i.test(path);
          const training=/^\/puzzles?(\/|$)/i.test(path)||/^\/lessons?(\/|$)/i.test(path);
          if(!bot&&!training){alert("Move Hints is disabled here. Open a computer/bot game, puzzle, or lesson.");return;}
          const board=document.querySelector("wc-chess-board, chess-board");
          if(!board){alert("Move Hints could not find the chessboard. Open a supported game or training position first.");return;}
          const state={active:true,board,timer:0,worker:null,overlay:null,status:null,thinking:false,lastFen:"",closed:false,originalPosition:board.style.position};
          window.__CM_MOVE_HINTS__=state;
          const stop=()=>{state.closed=true;clearInterval(state.timer);state.overlay?.remove();state.status?.remove();state.worker?.terminate();if(state.board.style.position==="relative")state.board.style.position=state.originalPosition;state.active=false;};
          state.stop=stop;
          const css=document.createElement("style");css.id="cm-move-hints-style";css.textContent="#cm-move-hints-svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:35}#cm-move-hints-status{position:fixed;z-index:2147483646;bottom:18px;left:50%;transform:translateX(-50%);padding:9px 14px;border:1px solid #60a5fa;border-radius:10px;background:#101827ed;color:#eff6ff;font:600 13px system-ui;box-shadow:0 8px 28px #0008}";document.head.appendChild(css);state.css=css;
          state.overlay=document.createElementNS("http://www.w3.org/2000/svg","svg");state.overlay.id="cm-move-hints-svg";state.overlay.setAttribute("viewBox","0 0 100 100");state.overlay.setAttribute("preserveAspectRatio","none");
          if(getComputedStyle(board).position==="static")board.style.position="relative";board.appendChild(state.overlay);
          state.status=document.createElement("div");state.status.id="cm-move-hints-status";state.status.textContent="Move Hints: loading chess rules…";document.body.appendChild(state.status);
          const getFen=()=>{try{const a=[board.game?.getFEN?.(),board.getFEN?.(),board.game?.fen,board.getAttribute("fen"),board.getAttribute("data-fen")];return a.find(x=>typeof x==="string"&&x.split(" ").length>=4)||"";}catch{return "";}};
          const clear=()=>{state.overlay.innerHTML="";};
          const color=()=>{try{const x=board.game?.getPlayingAs?.()??board.getPlayingAs?.();if(typeof x==="string"&&/black|^b$/i.test(x))return "b";if(typeof x==="string"&&/white|^w$/i.test(x))return "w";if(x===2)return "b";if(x===1)return "w";}catch{}const c=document.querySelector(".clock-bottom");return c?.classList.contains("clock-black")?"b":c?.classList.contains("clock-white")?"w":board.classList.contains("flipped")?"b":"w";};
          const draw=(from,to,side)=>{const pos=sq=>{const f=sq.charCodeAt(0)-97,r=Number(sq[1])-1,x=side==="b"?7-f:f,y=side==="b"?r:7-r;return{x:x*12.5,y:y*12.5};};const a=pos(from),b=pos(to);state.overlay.innerHTML='<rect x="'+(a.x+0.7)+'" y="'+(a.y+0.7)+'" width="11.1" height="11.1" rx="1.5" fill="#22c55e" fill-opacity=".22" stroke="#86efac" stroke-width=".8"/><rect x="'+(b.x+0.7)+'" y="'+(b.y+0.7)+'" width="11.1" height="11.1" rx="1.5" fill="#3b82f6" fill-opacity=".28" stroke="#93c5fd" stroke-width=".9"/>';};
          const loadScript=()=>new Promise((resolve,reject)=>{if(window.Chess)return resolve();const el=document.createElement("script");el.src="https://cdnjs.cloudflare.com/ajax/libs/chess.js/0.10.3/chess.min.js";el.onload=resolve;el.onerror=()=>reject(Error("Could not load chess.js."));document.head.appendChild(el);});
          const base="https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/",fallback="https://unpkg.com/stockfish@19.0.2/bin/";
          const boot='var base='+JSON.stringify(base)+';self.Module={locateFile:function(p){return base+p;}};try{importScripts('+JSON.stringify(base+"stockfish-19-single.js")+');}catch(e){base='+JSON.stringify(fallback)+';self.Module.locateFile=function(p){return base+p;};importScripts(base+"stockfish-19-single.js");}';
          try{const url=URL.createObjectURL(new Blob([boot],{type:"text/javascript"}));state.worker=new Worker(url);URL.revokeObjectURL(url);}catch(e){stop();alert("Move Hints could not start its analysis worker.");return;}
          let readyResolve;const ready=new Promise(resolve=>readyResolve=resolve);let pending=null;
          state.worker.onmessage=e=>{const line=String(e.data||"").trim();if(line==="uciok"){state.worker.postMessage("setoption name Threads value 1");state.worker.postMessage("setoption name Hash value 48");state.worker.postMessage("isready");}else if(line==="readyok")readyResolve();else if(line.startsWith("bestmove ")){const cb=pending;pending=null;cb?.(line.split(/\s+/)[1]);}};
          state.worker.onerror=()=>{state.status.textContent="Move Hints: engine failed to load.";};
          state.worker.postMessage("uci");
          try{await loadScript();await ready;}catch(e){stop();alert(e.message||"Move Hints failed to initialize.");return;}
          if(state.closed)return;
          const chess=new window.Chess();state.status.textContent="Move Hints active · green = piece to move · blue = destination · no automatic moves";
          const update=()=>{
            if(state.closed||state.thinking)return;
            const fen=getFen();if(!fen){clear();state.status.textContent="Move Hints: waiting for position data…";return;}
            const parts=fen.split(" "),isBot=/^\/play\/(computer|bot)(\/|$)/i.test(location.pathname);
            if(isBot&&parts[1]!==color()){clear();state.status.textContent="Move Hints: waiting for your turn…";state.lastFen=fen;return;}
            if(fen===state.lastFen&&state.overlay.childElementCount)return;
            if(!chess.load(fen)){clear();state.status.textContent="Move Hints: invalid position data.";return;}
            state.lastFen=fen;state.thinking=true;clear();state.status.textContent="Move Hints: analyzing…";
            pending=uci=>{if(state.closed)return;state.thinking=false;if(!uci||uci==="(none)"||getFen()!==fen){state.status.textContent="Move Hints: no suggestion available.";return;}const move=chess.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]||"q"});if(move){const orientation=color();draw(move.from,move.to,orientation);state.status.textContent="Move Hints · green: "+move.from+" · blue: "+move.to+" · play manually";}};
            state.worker.postMessage("stop");state.worker.postMessage("position fen "+fen);state.worker.postMessage("go movetime 900");
          };
          update();state.timer=setInterval(update,850);
        });
        actions.append(off,go);box.append(heading,message,note,actions);warning.append(box);document.body.append(warning);
      }
    };
    modEntries.forEach(([id])=>{const slug=id.slice(4),btn=panel.querySelector("#mod-"+slug);btn?.addEventListener("click",()=>modHandlers[slug]?.(btn));});

    panel.querySelector("#action-x_copyFen").addEventListener("click",()=>{const b=gameBoard();const fen=b?.game?.getFEN?.()||b?.getFEN?.()||b?.game?.fen||b?.getAttribute("fen")||b?.getAttribute("data-fen");if(typeof fen==="string"&&fen.split(" ").length>=4)copyText(fen);else alert("Chess.com has not exposed the current FEN on this page.");});
    panel.querySelector("#action-x_copyUrl").addEventListener("click",()=>copyText(location.href));
    panel.querySelector("#action-x_fullscreen").addEventListener("click",()=>{const b=gameBoard();if(!b){alert("Open a game first.");return;}if(document.fullscreenElement)document.exitFullscreen?.();else b.requestFullscreen?.().catch(()=>alert("Fullscreen was blocked by this browser."));});
    panel.querySelector("#action-x_resetBoard").addEventListener("click",()=>{const root=document.documentElement;Object.keys(features).filter(k=>k.startsWith("x_")).forEach(k=>{features[k]=false;root.classList.remove("cm-"+k);});saveFeatures();panel.querySelectorAll("button[id^='feature-x_']").forEach(el=>{el.textContent="Enable "+(entries.find(x=>x[0]===el.id.slice(8))?.[1]||"feature");el.classList.add("secondary");el.setAttribute("aria-pressed","false");});alert("Board view preferences reset.");});
    panel.querySelector("#action-x_findBoard").addEventListener("click",()=>gameBoard()?.scrollIntoView({behavior:"smooth",block:"center"})||alert("No chessboard found on this page."));
    panel.querySelector("#cm-copy-pgn").addEventListener("click",async()=>{const pgn=document.querySelector("textarea[aria-label*='PGN' i],textarea[class*='pgn' i],.notation-vertical-move-list");const text=pgn?.value||pgn?.innerText||document.querySelector("[data-cy='share-menu']")?.getAttribute("data-pgn");if(!text){alert("PGN is not exposed on this page. Open the game's analysis/share panel first.");return;}try{await navigator.clipboard.writeText(text);alert("PGN copied.");}catch{alert("Clipboard access was blocked by this browser.");}});
    panel.querySelector("#cm-save-profile").addEventListener("click",()=>{const name=prompt("Name this profile:");if(!name)return;const profiles=JSON.parse(localStorage.getItem("cm-profiles-v1")||"{}");profiles[name]=features;localStorage.setItem("cm-profiles-v1",JSON.stringify(profiles));alert("Profile saved.");});
    panel.querySelector("#cm-load-profile").addEventListener("click",()=>{const profiles=JSON.parse(localStorage.getItem("cm-profiles-v1")||"{}");const names=Object.keys(profiles);if(!names.length){alert("No saved profiles yet.");return;}const name=prompt("Enter profile name:\\n"+names.join(", "),names[0]);if(!name||!profiles[name])return;features={...featureDefaults,...profiles[name]};saveFeatures();alert("Profile loaded. The page will refresh to apply it.");location.reload();});
    panel.querySelector("#cm-reset-all").addEventListener("click",()=>{features={...featureDefaults};saveFeatures();settings={...defaults};save();alert("Preferences reset. The page will refresh.");location.reload();});
    refreshStates();applyFeatures();document.body.appendChild(panel);return panel;
  }
  function documentRefBuild(){return buildPanel();}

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
  applyFeatures();
  buildUI();
  new MutationObserver(() => { buildUI(); watchGame(); }).observe(document.documentElement, { childList: true, subtree: true });
  setInterval(watchGame, 1200);
  document.addEventListener("pointerup",()=>{if(features.moveSounds){try{const c=new AudioContext(),o=c.createOscillator(),g=c.createGain();o.frequency.value=520;g.gain.value=.025;o.connect(g);g.connect(c.destination);o.start();o.stop(c.currentTime+.045);o.onended=()=>c.close();}catch{}}if(features.boardEffects){const b=gameBoard();if(b){b.animate([{filter:"brightness(1)"},{filter:"brightness(1.13)"},{filter:"brightness(1)"}],{duration:220});}}},true);
  setInterval(()=>{if(!features.autoGame||!gameOver())return;const k=location.pathname+location.search;if(k===lastAutoGameKey)return;lastAutoGameKey=k;clearTimeout(autoGameTimer);autoGameTimer=setTimeout(()=>{if(!features.autoGame||!gameOver())return;const buttons=[...document.querySelectorAll("button,a,[role=button]")];const next=buttons.find(el=>{const t=(el.innerText||el.getAttribute("aria-label")||"").trim().toLowerCase();return /^(new game|play again|rematch|next game|find another game)$/.test(t);});next?.click();},1800);},900);
  console.log("[Chess.com Mods] Manager loaded.");
})();
