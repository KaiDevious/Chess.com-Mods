(() => {
  const ID = "seven-pawns-finale";
  const STYLE_ID = "seven-pawns-style";

  document.getElementById(ID)?.remove();
  document.getElementById(STYLE_ID)?.remove();

  const colors = [
    "#ff3155", "#ff922e", "#ffe34d", "#42e879",
    "#36e9ff", "#4385ff", "#bd69ff"
  ];

  const soulPositions = [
    [50, 50], [50, 23], [73, 36], [73, 64],
    [50, 77], [27, 64], [27, 36]
  ];

  const outerPositions = [
    [50, 50], [50, 3], [97, 27], [97, 73],
    [50, 97], [3, 73], [3, 27]
  ];

  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    @keyframes sp-twinkle {
      0%,100% { opacity:.25; }
      50% { opacity:1; }
    }

    @keyframes sp-heartbeat {
      0%,100% {
        filter:drop-shadow(0 0 18px #ff3155)
               drop-shadow(0 0 30px #ff3155);
      }
      12% {
        filter:drop-shadow(0 0 27px #ff3155)
               drop-shadow(0 0 45px #ff3155);
      }
      25% {
        filter:drop-shadow(0 0 18px #ff3155)
               drop-shadow(0 0 30px #ff3155);
      }
      42% {
        filter:drop-shadow(0 0 45px #ff3155)
               drop-shadow(0 0 75px #ff3155)
               drop-shadow(0 0 110px #ff3155);
      }
      62% {
        filter:drop-shadow(0 0 18px #ff3155)
               drop-shadow(0 0 30px #ff3155);
      }
    }

    #${ID} .pawn {
      position:absolute;
      left:50%;
      top:50%;
      transform:translate(-50%,-50%);
      font-size:clamp(55px,8vw,105px);
      line-height:1;
      opacity:0;
      z-index:3;
      will-change:left,top,filter;
    }
  `;
  document.head.appendChild(style);

  const overlay = document.createElement("div");
  overlay.id = ID;
  overlay.style.cssText = `
    position:fixed;inset:0;z-index:2147483647;
    overflow:hidden;isolation:isolate;cursor:pointer;
    background:radial-gradient(ellipse at center,
      #19102e,#080817 55%,#020208);
  `;

  const nebula = document.createElement("div");
  nebula.style.cssText = `
    position:absolute;inset:0;
    background:radial-gradient(ellipse at center,
      #5631a055,transparent 70%);
    filter:blur(35px);pointer-events:none;
  `;
  overlay.appendChild(nebula);

  for (let i = 0; i < 110; i++) {
    const star = document.createElement("div");
    const size = Math.random() * 2.5 + 1;
    star.style.cssText = `
      position:absolute;width:${size}px;height:${size}px;
      left:${Math.random() * 100}%;top:${Math.random() * 100}%;
      background:white;border-radius:50%;
      box-shadow:0 0 8px #cbd8ff;
      animation:sp-twinkle ${1.5 + Math.random() * 3}s infinite;
    `;
    overlay.appendChild(star);
  }

  const title = document.createElement("div");
  title.textContent = "SEVEN PAWNS";
  title.style.cssText = `
    position:absolute;top:9%;width:100%;text-align:center;
    color:#d9d5ff;font:600 clamp(12px,2vw,19px) Arial;
    letter-spacing:.65em;opacity:.75;pointer-events:none;
  `;
  overlay.appendChild(title);

  const pawns = colors.map(color => {
    const pawn = document.createElement("div");
    pawn.className = "pawn";
    pawn.textContent = "♟";
    pawn.style.color = color;
    pawn.style.filter = `drop-shadow(0 0 18px ${color})`;
    overlay.appendChild(pawn);
    return pawn;
  });

  // White flash stays visible behind the red pawn
  const flash = document.createElement("div");
  flash.style.cssText = `
    position:absolute;inset:0;background:white;
    opacity:0;z-index:10;pointer-events:none;
  `;
  overlay.appendChild(flash);

  document.body.appendChild(overlay);

  let finished = false;
  const timers = [];

  function later(fn, delay) {
    timers.push(setTimeout(fn, delay));
  }

  function cleanup() {
    if (finished) return;
    finished = true;
    timers.forEach(clearTimeout);
    document.removeEventListener("keydown", onKey);
    overlay.removeEventListener("click", skip);
    overlay.style.transition = "opacity .3s ease";
    overlay.style.opacity = "0";
    setTimeout(() => {
      overlay.remove();
      style.remove();
    }, 350);
  }

  function skip() { cleanup(); }

  function onKey(event) {
    if (event.key === "Escape") skip();
  }

  document.addEventListener("keydown", onKey);
  overlay.addEventListener("click", skip);

  // 1. Reveal seven pawns
  pawns.forEach((pawn, i) => {
    later(() => {
      pawn.style.transition = "opacity .3s ease";
      pawn.style.opacity = "1";
    }, i * 200);
  });

  // 2. Circular SOUL formation
  later(() => {
    pawns.forEach((pawn, i) => {
      pawn.style.transition =
        "left 1.1s ease-in-out,top 1.1s ease-in-out";
      pawn.style.left = soulPositions[i][0] + "%";
      pawn.style.top = soulPositions[i][1] + "%";
    });
  }, 1600);

  // 3. Spread outward
  later(() => {
    pawns.forEach((pawn, i) => {
      pawn.style.transition =
        "left 1.1s ease-in-out,top 1.1s ease-in-out";
      pawn.style.left = outerPositions[i][0] + "%";
      pawn.style.top = outerPositions[i][1] + "%";
    });
  }, 3400);

  // 4. Converge into red
  later(() => {
    pawns.slice(1).forEach(pawn => {
      pawn.style.transition =
        "left 2s cubic-bezier(.45,0,.55,1),top 2s cubic-bezier(.45,0,.55,1)";
      pawn.style.left = "50%";
      pawn.style.top = "50%";
    });
  }, 4700);

  // 5. White flash
  later(() => {
    flash.style.transition = "opacity .25s ease";
    flash.style.opacity = "1";
  }, 7200);

  // 6. Hide colored pawns and reveal red on white
  later(() => {
    pawns.slice(1).forEach(pawn => {
      pawn.style.opacity = "0";
    });

    pawns[0].style.filter =
      "drop-shadow(0 0 18px #ff3155) drop-shadow(0 0 30px #ff3155)";
    pawns[0].style.opacity = "1";
    pawns[0].style.zIndex = "11";
  }, 7500);

  // 7. Keep white flash and show red pawn
  later(() => {
    pawns[0].style.transition = "opacity .35s ease";
    pawns[0].style.opacity = "1";
  }, 7750);

  // 8. Two complete double-heartbeats: four pulses total
  later(() => {
    pawns[0].style.animation =
      "sp-heartbeat 1.5s ease-in-out 2";
  }, 8100);

  // 9. Fade the white flash only after both heartbeats finish
  later(() => {
    flash.style.transition = "opacity .8s ease";
    flash.style.opacity = "0";
    overlay.style.transition = "opacity .8s ease";
    overlay.style.opacity = "0";
  }, 11200);

  later(() => {
    finished = true;
    document.removeEventListener("keydown", onKey);
    overlay.removeEventListener("click", skip);
    overlay.remove();
    style.remove();
    console.log("Seven Pawns — Double Heartbeat Finale complete.");
  }, 12100);

  console.log("Seven Pawns — Double Heartbeat Finale started.");
})();