(() => {
  "use strict";
  if (window.__CM_LOCAL_ENGINE_TEST__) return;
  window.__CM_LOCAL_ENGINE_TEST__ = true;

  const addLibrary = () => new Promise((resolve, reject) => {
    if (unsafeWindow.Chess) return resolve();
    const script = document.createElement("script");
    script.src = "https://cdnjs.cloudflare.com/ajax/libs/chess.js/0.10.3/chess.min.js";
    script.onload = resolve;
    script.onerror = () => reject(new Error("Could not load chess.js."));
    document.head.appendChild(script);
  });

  const css = document.createElement("style");
  css.textContent = `
    #cm-engine-test{position:fixed;inset:0;z-index:2147483647;background:#050807df;backdrop-filter:blur(12px);display:grid;place-items:center;padding:16px;color:#edf5ee;font:14px/1.5 system-ui,sans-serif}
    #cm-engine-test .box{width:min(720px,100%);max-height:92vh;overflow:auto;background:#141b17;border:1px solid #526b58;border-radius:20px;padding:22px;box-shadow:0 24px 80px #000b}
    #cm-engine-test h2{margin:0 0 4px;font-size:22px}#cm-engine-test .muted{color:#a3b2a7;font-size:12px}
    #cm-engine-test .board{display:grid;grid-template-columns:repeat(8,1fr);width:min(440px,100%);margin:18px auto;border:3px solid #29372e}
    #cm-engine-test .sq{aspect-ratio:1;display:grid;place-items:center;font-size:clamp(22px,5vw,42px);border:0;padding:0}
    #cm-engine-test .light{background:#e5d7bd;color:#171717}#cm-engine-test .dark{background:#71906f;color:#111}
    #cm-engine-test .controls{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
    #cm-engine-test button{cursor:pointer;border:1px solid #62805e;background:#263a2a;color:#f2fff0;padding:9px 14px;border-radius:10px;font-weight:650}
    #cm-engine-test button:disabled{opacity:.4;cursor:not-allowed}
    #cm-engine-test .log{max-height:130px;overflow:auto;background:#0b100d;border-radius:10px;padding:10px;margin-top:14px;font:12px/1.6 ui-monospace,monospace}
    #cm-engine-test .status{text-align:center;margin:10px 0;font-weight:650;color:#b7e99c}
  `;
  document.head.appendChild(css);

  const overlay = document.createElement("div");
  overlay.id = "cm-engine-test";
  overlay.innerHTML = `
    <div class="box">
      <div style="display:flex;justify-content:space-between;gap:12px;align-items:start">
        <div><h2>Local Engine Test</h2><div class="muted">Offline-style self-play sandbox · never interacts with a Chess.com game</div></div>
        <button id="cm-et-close">Close</button>
      </div>
      <div class="status" id="cm-et-status">Loading chess rules…</div>
      <div class="board" id="cm-et-board"></div>
      <div class="controls">
        <button id="cm-et-start" disabled>Start 5-move test</button>
        <button id="cm-et-stop" disabled>Stop</button>
        <button id="cm-et-reset" disabled>Reset</button>
      </div>
      <div class="muted" style="text-align:center;margin-top:10px">Each side chooses a legal move using a shallow minimax material evaluation. Delay is randomly 1–10 seconds. Test ends after at least 5 plies or when the game ends.</div>
      <div class="log" id="cm-et-log">Waiting for engine…</div>
    </div>`;
  document.body.appendChild(overlay);

  const $ = id => overlay.querySelector("#" + id);
  const glyph = { w:{k:"♔",q:"♕",r:"♖",b:"♗",n:"♘",p:"♙"}, b:{k:"♚",q:"♛",r:"♜",b:"♝",n:"♞",p:"♟"} };
  const values = {p:100,n:320,b:335,r:500,q:900,k:0};
  let game, timer = null, running = false, closed = false, plies = 0, log = [];

  function evaluate(g) {
    const board = g.board();
    let score = 0;
    for (let r=0;r<8;r++) for(let c=0;c<8;c++) {
      const p=board[r][c]; if(!p) continue;
      const sign=p.color==="w"?1:-1, kind=p.type;
      score += sign * values[kind];
      if(kind!=="k") {
        const center = 3.5-(Math.abs(3.5-r)+Math.abs(3.5-c))/2;
        score += sign * center * (kind==="p"?5:kind==="n"||kind==="b"?9:2);
      }
    }
    return score;
  }

  function search(g, depth, alpha, beta, maximizing) {
    if(depth===0 || g.game_over()) return evaluate(g);
    const moves=g.moves();
    if(maximizing) {
      let best=-Infinity;
      for(const san of moves) {g.move(san);best=Math.max(best,search(g,depth-1,alpha,beta,false));g.undo();alpha=Math.max(alpha,best);if(beta<=alpha)break;}
      return best;
    }
    let best=Infinity;
    for(const san of moves) {g.move(san);best=Math.min(best,search(g,depth-1,alpha,beta,true));g.undo();beta=Math.min(beta,best);if(beta<=alpha)break;}
    return best;
  }

  function bestMove() {
    const maximizing=game.turn()==="w", moves=game.moves();
    let best=[], bestScore=maximizing?-Infinity:Infinity;
    for(const san of moves) {
      game.move(san);
      const score=search(game,1,-Infinity,Infinity,!maximizing);
      game.undo();
      if((maximizing&&score>bestScore)||(!maximizing&&score<bestScore)){bestScore=score;best=[san];}
      else if(score===bestScore)best.push(san);
    }
    return best.length?best[Math.floor(Math.random()*best.length)]:null;
  }

  function render() {
    const board=$("cm-et-board"); board.innerHTML="";
    const matrix=game.board();
    for(let r=0;r<8;r++) for(let c=0;c<8;c++) {
      const p=matrix[r][c], cell=document.createElement("div");
      cell.className="sq "+((r+c)%2?"dark":"light");
      cell.textContent=p?glyph[p.color][p.type]:"";
      board.appendChild(cell);
    }
    $("cm-et-status").textContent=game.game_over()?(game.in_checkmate()?"Checkmate — test complete.":"Draw — test complete."):`Ply ${plies} · ${game.turn()==="w"?"White":"Black"} to move`;
    $("cm-et-log").textContent=log.join("\n")||"No moves yet.";
    $("cm-et-start").disabled=running||game.game_over()||plies>=5;
    $("cm-et-stop").disabled=!running;
    $("cm-et-reset").disabled=running;
  }

  function stop(message) {
    running=false; if(timer)clearTimeout(timer); timer=null;
    if(message)$("cm-et-status").textContent=message;
    render();
  }

  function tick() {
    if(!running)return;
    if(game.game_over()){stop("Game ended before 5 plies.");return;}
    const san=bestMove();
    if(!san){stop("No legal moves.");return;}
    const side=game.turn()==="w"?"White":"Black";
    game.move(san); plies++;
    log.push(`${plies}. ${side}: ${san}`);
    render();
    if(plies>=5){stop("5-ply test complete — passed.");return;}
    timer=setTimeout(tick,1000+Math.floor(Math.random()*9001));
  }

  function reset() {
    if(running)return;
    game=new unsafeWindow.Chess();plies=0;log=[];render();
  }

  $("cm-et-start").addEventListener("click",()=>{if(running||plies>=5||game.game_over())return;running=true;render();timer=setTimeout(tick,1000+Math.floor(Math.random()*9001));});
  $("cm-et-stop").addEventListener("click",()=>stop("Test stopped by user."));
  $("cm-et-reset").addEventListener("click",reset);
  $("cm-et-close").addEventListener("click",()=>{
    closed = true;
    running = false;
    if (timer) clearTimeout(timer);
    timer = null;
    overlay.remove();
    css.remove();
    window.__CM_LOCAL_ENGINE_TEST__ = false;
  });
  addLibrary().then(()=>{
    if (closed) return;
    reset();
    $("cm-et-status").textContent="Ready — start the local test.";
  }).catch(e=>{
    if (!closed) $("cm-et-status").textContent=e.message;
  });
})();