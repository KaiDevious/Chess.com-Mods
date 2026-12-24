// ==UserScript==
// @name         Chess.com Mods
// @namespace    https://github.com/KaiDevious/Chess.com-Mods
// @version      0.2.1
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
        <div class="cm-head"><div class="cm-brand"><div class="cm-mark">♞</div><div><h2>Chess Menu</h2><div class="cm-subtitle">Xbox 360 Blades-style menu</div></div></div><div class="cm-head-actions"><span class="cm-active">ONLINE</span><button class="cm-action" id="cm-guide-close" type="button" aria-label="Close guide">✕</button></div></div>
        <div class="cm-grid">
          <div class="cm-card"><strong>Seven Pawns</strong><div class="cm-muted">Double Heartbeat Finale animation</div><label style="margin-top:12px">Enable animation <input id="cm-seven" type="checkbox"></label><div class="cm-muted" style="margin-top:12px">Play animation</div><select id="cm-timing"><option value="start">At game start</option><option value="end">At game end</option><option value="both">At both start and end</option><option value="manual">Manual only</option></select><button class="cm-action" id="cm-replay" style="margin-top:10px">▶ Play now</button></div>
          <div class="cm-card"><strong>Deltarune — Dark World</strong><div class="cm-muted">Dark World board atmosphere and custom pieces</div><label style="margin-top:12px">Enable theme <input id="cm-theme" type="checkbox"></label></div>
          <div class="cm-card"><strong>Local Engine Test</strong><div class="cm-muted">Run a self-play sandbox that chooses legal moves and completes at least five plies. It never touches a live Chess.com game.</div><button class="cm-action" id="cm-engine-test" style="margin-top:12px">Launch test</button></div><div class="cm-card"><strong>Move Mark</strong><div class="cm-muted">AI suggests a move with an arrow. You move the piece yourself.</div><button class="cm-action" id="cm-coach-marker" style="margin-top:12px">Start</button></div><div class="cm-card"><strong>Module library</strong><div class="cm-muted">Modules are loaded from the repository, so updates can be published without replacing this manager.</div><a href="https://github.com/KaiDevious/Chess.com-Mods/tree/main/mods" target="_blank" rel="noopener" style="display:inline-block;color:#a9df79;margin-top:12px">Browse repository modules ↗</a></div>
          <div class="cm-card"><strong>Dropdown appearance</strong><div class="cm-muted">Choose the accent color for the Mods menu.</div><select id="cm-accent"><option value="green">Chess green</option><option value="purple">Purple glow</option><option value="blue">Electric blue</option><option value="red">Crimson</option><option value="orange">Amber</option></select><div class="cm-muted" style="margin-top:12px">Your preferences are saved in this browser.</div><button class="cm-action" id="cm-reset" style="margin-top:12px">Reset settings</button></div>
        </div>
      </div>`;

    panel.querySelector("#cm-guide-close").addEventListener("click", () => { panelOpen=false; panel.classList.remove("open"); const trigger=document.getElementById("chess-mods-trigger"); trigger?.setAttribute("aria-expanded","false"); if(trigger?.lastElementChild)trigger.lastElementChild.textContent="⌄"; });
    const oldGrid = panel.querySelector(".cm-grid");
    const cards = Array.from(oldGrid.querySelectorAll(".cm-card"));
    const layout = document.createElement("div");
    layout.className = "cm-guide-layout";
    const blades = document.createElement("nav");
    blades.className = "cm-blades";
    blades.setAttribute("aria-label","Mods Center sections");
    const content = document.createElement("div");
    content.className = "cm-content";
    const sections = [
      {id:"mods",label:"My Mods",icon:"▦",note:"Installed modules and tools.",cards:[0,2,3,4]},
      {id:"themes",label:"Themes",icon:"◈",note:"Change the look and atmosphere.",cards:[1]},
      {id:"settings",label:"Settings",icon:"⚙",note:"Personalize your Mods Center.",cards:[5]},
      {id:"about",label:"About",icon:"ⓘ",note:"Chess.com Mods · community project.",cards:[]}
    ];
    sections.forEach((section,index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "cm-blade" + (index===0?" active":"");
      button.dataset.page = section.id;
      button.innerHTML = '<span class="cm-blade-icon">'+section.icon+'</span><span>'+section.label+'</span>';
      blades.appendChild(button);
      const page = document.createElement("section");
      page.className = "cm-page" + (index===0?" active":"");
      page.dataset.page = section.id;
      const title = document.createElement("h3");
      title.className = "cm-page-title";
      title.textContent = section.label;
      const note = document.createElement("p");
      note.className = "cm-page-note";
      note.textContent = section.note;
      page.append(title,note);
      const cardGrid = document.createElement("div");
      cardGrid.className = "cm-page-cards";
      page.appendChild(cardGrid);
      if(section.id==="about"){
        const about = document.createElement("div");
        about.className = "cm-card";
        about.innerHTML = "<strong>Chess.com Mods</strong><div class='cm-muted'>A collection of independent enhancements for Chess.com. Settings are stored locally in this browser. Modules are maintained at GitHub.</div><a href='https://github.com/KaiDevious/Chess.com-Mods' target='_blank' rel='noopener' style='display:inline-block;margin-top:14px'>Open project repository ↗</a>";
        cardGrid.appendChild(about);
      }
      section.cards.forEach(cardIndex => { if(cards[cardIndex]) cardGrid.appendChild(cards[cardIndex]); });
      content.appendChild(page);
      button.addEventListener("click", () => {
        blades.querySelectorAll(".cm-blade").forEach(item => item.classList.toggle("active",item===button));
        content.querySelectorAll(".cm-page").forEach(item => item.classList.toggle("active",item.dataset.page===section.id));
      });
    });
    oldGrid.replaceWith(layout);
    layout.append(blades,content);
    panel.querySelector("#cm-collapse")?.remove();
    panel.querySelector(".cm-toolbar")?.remove();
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
    panel.querySelector("#cm-coach-marker").addEventListener("click", () => {
      try {
        (0, eval)(MOVE_MARK_SOURCE);
      } catch (e) {
        console.error("[Chess.com Mods] Move Mark failed to start", e);
        alert("Move Mark failed to start. Check the browser console for details.");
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
