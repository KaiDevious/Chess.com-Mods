(() => {
  "use strict";
  if (window.__CM_COACH_MARKER__) return;
  if (!/\/play\/(computer|bot)(\/|$)/i.test(location.pathname)) {
    alert("Move Mark only runs in Chess.com computer/bot games.");
    return;
  }
  window.__CM_COACH_MARKER__ = true;
  const page = window;
  const board = page.document.querySelector("wc-chess-board, chess-board");
  if (!board) {
    window.__CM_COACH_MARKER__ = false;
    alert("Could not find the Chess.com bot board. Open the game first, then launch the marker.");
    return;
  }

  let closed=false, timer=0, lastFen="", thinking=false, game=null, overlay=null, label=null;
  const originalPosition=board.style.position;
  const css=document.createElement("style");
  css.textContent="#cm-coach-marker-svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:30;overflow:visible}"+
    "#cm-coach-marker-label{position:fixed;z-index:2147483000;left:50%;bottom:22px;transform:translateX(-50%);padding:9px 14px;border:1px solid #a3e63566;border-radius:999px;background:#101a12ed;color:#eaffd7;font:600 12px/1.3 system-ui,sans-serif;box-shadow:0 8px 30px #0007;pointer-events:none}"+
    "#cm-coach-marker-label button{margin-left:10px;border:0;background:transparent;color:#c5d8bd;font:inherit;pointer-events:auto;cursor:pointer}";
  document.head.appendChild(css);

  const getFen=()=>{
    try {
      const candidates=[
        typeof board.game?.getFEN==="function"?board.game.getFEN():null,
        typeof board.getFEN==="function"?board.getFEN():null,
        typeof board.game?.fen==="string"?board.game.fen:null,
        board.getAttribute("fen"),
        board.getAttribute("data-fen")
      ];
      return candidates.find(value=>typeof value==="string"&&value.split(" ").length>=4)||"";
    } catch { return ""; }
  };
  function getPlayerColor(){
    try {
      const value=typeof board.game?.getPlayingAs==="function"?board.game.getPlayingAs():
        typeof board.getPlayingAs==="function"?board.getPlayingAs():null;
      if(typeof value==="string"){
        const v=value.toLowerCase();
        if(v==="w"||v.includes("white"))return "w";
        if(v==="b"||v.includes("black"))return "b";
      }
      if(value===1)return "w";
      if(value===2)return "b";
    } catch {}
    const bottomClock=document.querySelector(".clock-bottom");
    if(bottomClock?.classList.contains("clock-white"))return "w";
    if(bottomClock?.classList.contains("clock-black"))return "b";
    return board.classList.contains("flipped")?"b":"w";
  }

  // Stockfish 19 single-threaded browser engine (GPL-3.0).
  const ENGINE_BASE="https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/";
  const ENGINE_SCRIPT=ENGINE_BASE+"stockfish-19-single.js";
  let engine=null,engineReady=null,pendingBestMove=null,engineResolve=null,engineReject=null;
  function startEngine(){
    if(engineReady)return engineReady;
    engineReady=new Promise((resolve,reject)=>{
      engineResolve=resolve;engineReject=reject;
      const fallbackBase="https://unpkg.com/stockfish@19.0.2/bin/";
      const bootstrap="var engineBase="+JSON.stringify(ENGINE_BASE)+";self.Module={locateFile:function(path){return engineBase+path;}};try{importScripts("+JSON.stringify(ENGINE_SCRIPT)+");}catch(firstError){engineBase="+JSON.stringify(fallbackBase)+";self.Module.locateFile=function(path){return engineBase+path;};try{importScripts(engineBase+'stockfish-19-single.js');}catch(secondError){setTimeout(function(){throw secondError;},0);}}";
      try{
        const workerUrl=URL.createObjectURL(new Blob([bootstrap],{type:"text/javascript"}));
        engine=new Worker(workerUrl);URL.revokeObjectURL(workerUrl);
        engine.onmessage=event=>{
          const line=String(event.data||"").trim();
          if(line==="uciok"){engine.postMessage("setoption name Threads value 1");engine.postMessage("setoption name Hash value 64");engine.postMessage("isready");}
          else if(line==="readyok"){engineResolve?.();engineResolve=null;engineReject=null;}
          else if(line.startsWith("bestmove ")){
            const match=line.match(/^bestmove\s+(\S+)/),callback=pendingBestMove;pendingBestMove=null;
            if(callback)callback(match&&match[1]!=="(none)"?match[1]:null);
          }
        };
        engine.onerror=event=>{
          const error=new Error("Stockfish failed to load. Check the engine download and browser console.");
          engineReject?.(error);engineReject=null;engineResolve=null;
          if(pendingBestMove){const cb=pendingBestMove;pendingBestMove=null;cb(null,error);}
          console.error("[Chess.com Mods] Stockfish worker error",event);
        };
        engine.postMessage("uci");
      }catch(error){engineReject?.(error);engineReject=null;engineResolve=null;}
    });
    return engineReady;
  }
  function chooseMove(fen){
    return startEngine().then(()=>new Promise((resolve,reject)=>{
      if(!engine)return reject(new Error("Stockfish is unavailable."));
      if(pendingBestMove){const old=pendingBestMove;pendingBestMove=null;old(null,new Error("Search replaced."));}
      pendingBestMove=(uci,error)=>{
        if(error)return reject(error);
        if(!uci||!game.load(fen))return resolve(null);
        try{resolve(game.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]||"q"})||null);}
        catch(e){reject(e);}
      };
      engine.postMessage("stop");engine.postMessage("position fen "+fen);engine.postMessage("go movetime 2500");
    }));
  }
  function squarePoint(square,color){
    const file=square.charCodeAt(0)-97,rank=Number(square[1])-1;
    const x=color==="b"?7-file:file, y=color==="b"?rank:7-rank;
    return {x:(x+.5)*100,y:(y+.5)*100};
  }
  function clearArrow(){if(overlay)overlay.innerHTML="";}
  function drawArrow(from,to,color){
    const a=squarePoint(from,color),b=squarePoint(to,color);
    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1,ux=dx/len,uy=dy/len;
    const sx=a.x+ux*7,sy=a.y+uy*7,ex=b.x-ux*13,ey=b.y-uy*13,px=-uy,py=ux,head=5.5;
    const points=ex+","+ey+" "+(ex-ux*head*2+px*head)+","+(ey-uy*head*2+py*head)+" "+(ex-ux*head*2-px*head)+","+(ey-uy*head*2-py*head);
    overlay.innerHTML='<defs><filter id="cm-glow"><feGaussianBlur stdDeviation="2.5" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>'+
      '<path d="M '+sx+' '+sy+' L '+ex+' '+ey+'" stroke="#b7ff59" stroke-width="3.8" stroke-linecap="round" opacity=".96" filter="url(#cm-glow)"/>'+
      '<polygon points="'+points+'" fill="#d7ff91" filter="url(#cm-glow)"/>'+
      '<circle cx="'+a.x+'" cy="'+a.y+'" r="5" fill="#b7ff59" opacity=".85"/>'+
      '<circle cx="'+b.x+'" cy="'+b.y+'" r="8" fill="#b7ff59" fill-opacity=".2" stroke="#d7ff91" stroke-width="2.5"/>';
  }
  function positionOverlay(){
    if(!overlay||!board.isConnected)return;
    if(getComputedStyle(board).position==="static")board.style.position="relative";
    if(overlay.parentElement!==board)board.appendChild(overlay);
  }
  function update(){
    if(closed||thinking)return;
    const fen=getFen(),playerColor=getPlayerColor();
    if(!fen||!playerColor){clearArrow();label.firstChild.textContent="Waiting for Chess.com bot game state…";return;}
    if(fen.split(" ")[1]!==playerColor){clearArrow();label.firstChild.textContent="Waiting for your turn…";lastFen=fen;return;}
    if(fen===lastFen&&overlay.childElementCount)return;
    lastFen=fen;thinking=true;clearArrow();label.firstChild.textContent="Stockfish 19 analyzing tactics…";
    chooseMove(fen).then(move=>{
      if(closed)return;
      if(move&&getFen()===fen){positionOverlay();drawArrow(move.from,move.to,playerColor);label.firstChild.textContent="Stockfish 19: "+move.from+" → "+move.to+" · make the move yourself";}
      else if(getFen()===fen){clearArrow();label.firstChild.textContent="No suggestion available for this position.";}
    }).catch(error=>{if(!closed){console.error("[Chess.com Mods] Move Mark error",error);label.firstChild.textContent=error.message||"Could not analyze this position.";}}).finally(()=>{thinking=false;});
  }
  function cleanup(){
    closed=true;if(timer)clearInterval(timer);
    overlay?.remove();label?.remove();css.remove();
    if(engine){engine.postMessage("quit");engine.terminate();engine=null;}
    if(board&&board.style.position==="relative")board.style.position=originalPosition;
    window.__CM_COACH_MARKER__=false;
  }

  overlay=document.createElementNS("http://www.w3.org/2000/svg","svg");
  overlay.id="cm-coach-marker-svg";overlay.setAttribute("viewBox","0 0 100 100");overlay.setAttribute("preserveAspectRatio","none");
  positionOverlay();
  label=document.createElement("div");label.id="cm-coach-marker-label";
  const status=document.createElement("span");status.textContent="Loading chess rules…";
  const close=document.createElement("button");close.type="button";close.textContent="Close";close.addEventListener("click",cleanup);
  label.append(status,close);document.body.appendChild(label);

  function loadChess(){
    return new Promise((resolve,reject)=>{
      if(page.Chess)return resolve();
      const script=document.createElement("script");
      script.src="https://cdnjs.cloudflare.com/ajax/libs/chess.js/0.10.3/chess.min.js";
      script.onload=resolve;script.onerror=()=>reject(new Error("Could not load chess.js."));
      document.head.appendChild(script);
    });
  }
  loadChess().then(()=>{
    if(closed)return;
    game=new page.Chess();status.textContent="Starting Stockfish 19…";
    startEngine().then(()=>{if(closed)return;status.textContent="Stockfish 19 ready · waiting for your turn";update();timer=setInterval(update,650);window.addEventListener("resize",positionOverlay);}).catch(error=>{if(!closed){status.textContent=error.message;window.__CM_COACH_MARKER__=false;}});
  }).catch(error=>{if(!closed){status.textContent=error.message;window.__CM_COACH_MARKER__=false;}});
})();