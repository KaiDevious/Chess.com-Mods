(() => {
  "use strict";

  // Avoid duplicate overlays if Chess.com performs an in-page navigation.
  if (document.getElementById("seven-pawns-cutscene")) return;

  const colors = [
    { name: "red", value: "#ff303b" },
    { name: "orange", value: "#ff8a25" },
    { name: "yellow", value: "#ffe34b" },
    { name: "green", value: "#48f078" },
    { name: "cyan", value: "#39e8f2" },
    { name: "blue", value: "#438cff" },
    { name: "purple", value: "#bd68ff" }
  ];

  const pawnShape = `
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <path d="M50 8
        C38 8 30 17 30 29
        C30 38 35 44 42 48
        L35 67
        C25 70 19 77 17 86
        L83 86
        C81 77 75 70 65 67
        L58 48
        C65 44 70 38 70 29
        C70 17 62 8 50 8 Z
        M40 59 L60 59 L64 68 L36 68 Z"/>
    </svg>`;

  const overlay = document.createElement("div");
  overlay.id = "seven-pawns-cutscene";
  overlay.setAttribute("role", "presentation");
  overlay.setAttribute("aria-label", "Seven Pawns finale intro");

  const stage = document.createElement("div");
  stage.className = "sp-stage";

  const pawns = colors.map((color, index) => {
    const pawn = document.createElement("div");
    pawn.className = "sp-pawn";
    pawn.dataset.color = color.name;
    pawn.style.setProperty("--pawn-color", color.value);
    pawn.innerHTML = pawnShape;
    pawn.setAttribute("aria-hidden", "true");
    stage.appendChild(pawn);
    return pawn;
  });

  const flash = document.createElement("div");
  flash.className = "sp-flash";
  stage.appendChild(flash);
  overlay.appendChild(stage);
  document.documentElement.appendChild(overlay);

  let finished = false;
  const timers = [];

  const wait = (ms) => new Promise(resolve => {
    const timer = window.setTimeout(resolve, ms);
    timers.push(timer);
  });

  function finish() {
    if (finished) return;
    finished = true;
    timers.forEach(window.clearTimeout);
    overlay.classList.add("is-leaving");
    window.setTimeout(() => overlay.remove(), 950);
    document.removeEventListener("keydown", onKeyDown, true);
  }

  function onKeyDown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      finish();
    }
  }

  overlay.addEventListener("click", finish);
  document.addEventListener("keydown", onKeyDown, true);

  const formation = [
    [50, 50],
    [24, 37],
    [76, 37],
    [12, 70],
    [38, 78],
    [62, 78],
    [88, 70]
  ];

  async function play() {
    // Let the black screen settle before the first pawn arrives.
    await wait(650);
    if (finished) return;

    // The red pawn is the sole focal point at first.
    pawns[0].classList.add("is-visible", "is-pulsing");
    await wait(1550);
    if (finished) return;

    // Six more pawns enter one at a time around the center.
    for (let i = 1; i < pawns.length; i++) {
      const angle = ((i - 1) / 6) * Math.PI * 2 - Math.PI / 2;
      const radius = 27;
      pawns[i].style.left = `${50 + Math.cos(angle) * radius}%`;
      pawns[i].style.top = `${50 + Math.sin(angle) * radius}%`;
      pawns[i].classList.add("is-visible", "is-pulsing");
      await wait(520);
      if (finished) return;
    }

    await wait(950);
    if (finished) return;

    // Gather into a balanced, seven-pawn finale formation.
    pawns.forEach((pawn, index) => {
      pawn.style.left = `${formation[index][0]}%`;
      pawn.style.top = `${formation[index][1]}%`;
      pawn.classList.add("is-gathered");
    });

    await wait(1350);
    if (finished) return;

    // One last synchronized surge, then reveal the live board underneath.
    pawns.forEach(pawn => pawn.classList.remove("is-pulsing"));
    overlay.classList.add("is-flashing");
    await wait(520);
    finish();
  }

  // A reduced-motion user still gets the reveal, without the long animation.
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    finish();
  } else {
    play().catch(finish);
  }
})();
