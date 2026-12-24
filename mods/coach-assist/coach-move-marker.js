(() => {
  "use strict";
  if (window.__CM_COACH_MARKER__) return;
  if (!/\/play\/(computer|bot)(\/|$)/i.test(location.pathname)) {
    alert("Coach Move Marker only runs in Chess.com computer/bot games.");
    return;
  }
  window.__CM_COACH_MARKER__ = true;
  const page = unsafeWindow;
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

  const values={p:100,n:320,b:335,r:500,q:900,k:0};
  function evaluate(g){
    const matrix=g.board(); let score=0;
    for(let r=0;r<8;r++)for(let c=0;c<8;c++){
      const p=matrix[r][c]; if(!p)continue;
      const sign=p.color==="w"?1:-1;
      score+=sign*values[p.type];
      if(p.type!=="k"){
        const center=3.5-(Math.abs(3.5-r)+Math.abs(3.5-c))/2;
        score+=sign*center*(p.type==="p"?5:p.type==="n"||p.type==="b"?9:2);
      }
    }
    return score;
  }
  function search(g,depth,alpha,beta,maximizing){
    if(depth===0||g.game_over())return evaluate(g);
    const moves=g.moves();
    if(maximizing){
      let best=-Infinity;
      for(const san of moves){g.move(san);best=Math.max(best,search(g,depth-1,alpha,beta,false));g.undo();alpha=Math.max(alpha,best);if(beta<=alpha)break;}
      return best;
    }
    let best=Infinity;
    for(const san of moves){g.move(san);best=Math.min(best,search(g,depth-1,alpha,beta,true));g.undo();beta=Math.min(beta,best);if(beta<=alpha)break;}
    return best;
  }
  function chooseMove(fen){
    if(!game.load(fen))return null;
    const maximizing=game.turn()==="w", moves=game.moves({verbose:true});
    let best=null,bestScore=maximizing?-Infinity:Infinity;
    for(const move of moves){
      game.move(move.san);
      const score=search(game,1,-Infinity,Infinity,!maximizing);
      game.undo();
      if((maximizing&&score>bestScore)||(!maximizing&&score<bestScore)){bestScore=score;best=move;}
    }
    return best;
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
    const turn=fen.split(" ")[1];
    if(turn!==playerColor){clearArrow();label.firstChild.textContent="Coach is thinking…";lastFen=fen;return;}
    if(fen===lastFen&&overlay.childElementCount)return;
    lastFen=fen;thinking=true;label.firstChild.textContent="Engine thinking…";
    setTimeout(()=>{
      if(closed)return;
      try{
        const move=chooseMove(fen);
        if(move&&!closed&&getFen()===fen){
          positionOverlay();drawArrow(move.from,move.to,playerColor);
          label.firstChild.textContent="Suggested: "+move.from+" → "+move.to+" · make the move yourself";
        }else{clearArrow();label.firstChild.textContent="No suggestion available for this position.";}
      }catch(error){console.error("[Chess.com Mods] Coach marker error",error);label.firstChild.textContent="Could not analyze this position.";}
      thinking=false;
    },20);
  }
  function cleanup(){
    closed=true;if(timer)clearInterval(timer);
    overlay?.remove();label?.remove();css.remove();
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
    game=new page.Chess();status.textContent="Coach marker ready · waiting for your turn";
    update();timer=setInterval(update,650);window.addEventListener("resize",positionOverlay);
  }).catch(error=>{if(!closed)status.textContent=error.message;});
})();