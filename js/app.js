// 画面遷移、進み具合の保存、年賀状
(() => {
  const { games, storage, sound } = NENGA;
  const KEY = "nenga2027-progress";
  const $ = (id) => document.getElementById(id);

  let cleared = new Set(storage.get(KEY, []));
  let current = null;
  let cleanup = null;

  const remaining = () => games.filter((g) => !cleared.has(g.id)).length;

  function show(id) {
    document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === id));
    window.scrollTo(0, 0);
  }

  // ---------- スタート ----------
  $("startBtn").addEventListener("click", () => {
    sound.unlock();
    sound.play("pon");
    games.forEach((g) => g.preload && g.preload());
    goMap();
  });

  // ---------- マップ ----------
  function goMap() {
    sound.bgm("lobby");
    renderMap();
    show("map");
  }

  function renderMap() {
    const list = $("stageList");
    list.innerHTML = "";
    games.forEach((g, i) => {
      const b = document.createElement("button");
      b.className = "stage" + (cleared.has(g.id) ? " cleared" : "");
      b.innerHTML = `
        <span class="stage-icon">${g.icon}</span>
        <span class="stage-body">
          <span class="stage-no">その${i + 1}</span>
          <span class="stage-name">${g.name}</span>
          <span class="stage-desc">${g.short}</span>
        </span>
        <span class="stamp">済</span>`;
      b.addEventListener("click", () => {
        sound.unlock();
        sound.play("tap");
        startGame(g);
      });
      list.appendChild(b);
    });

    const left = remaining();
    $("progressText").textContent = `${games.length - left} / ${games.length} クリア`;
    const letter = $("letterBtn");
    if (left === 0) {
      letter.disabled = false;
      letter.classList.add("ready");
      letter.innerHTML = "📮 年賀状が届いたよ！<small>タップしてひらく</small>";
    } else {
      letter.disabled = true;
      letter.classList.remove("ready");
      letter.innerHTML = `🔒 年賀状<small>あと ${left} つクリアで届くよ</small>`;
    }
  }

  $("letterBtn").addEventListener("click", openLetter);

  $("resetBtn").addEventListener("click", () => {
    if (!confirm("クリアした記録を消して最初からやり直す？")) return;
    cleared = new Set();
    storage.set(KEY, []);
    renderMap();
  });

  const soundBtn = $("soundBtn");
  const syncSoundBtn = () => (soundBtn.textContent = sound.enabled ? "🔊" : "🔇");
  syncSoundBtn();
  soundBtn.addEventListener("click", () => {
    sound.unlock();
    sound.toggle();
    syncSoundBtn();
    sound.play("tap");
  });

  // ---------- ゲーム ----------
  function startGame(g) {
    current = g;
    $("gameTitle").textContent = g.name;
    $("gameHelp").textContent = g.help;
    sound.bgm(g.bgm || "lobby"); // ゲームごとに BGM を指定できる（未指定ならロビーと同じ曲）
    show("game"); // 先に表示しないと盤面の幅が 0 になる
    mount();
  }

  function mount() {
    unmount();
    hideOverlays();
    const root = $("gameRoot");
    root.innerHTML = "";
    root.className = "game-root game-" + current.id;
    const api = {
      clear: onClear,
      fail: onFail,
      restart: mount,
      sound,
      vibrate: NENGA.vibrate,
    };
    cleanup = current.mount(root, api) || null;
  }

  function unmount() {
    if (cleanup) {
      try {
        cleanup();
      } catch (e) {
        console.error(e);
      }
      cleanup = null;
    }
  }

  function hideOverlays() {
    $("clearOverlay").classList.remove("show");
    $("failOverlay").classList.remove("show");
  }

  $("backBtn").addEventListener("click", () => {
    unmount();
    hideOverlays();
    goMap();
  });

  function onClear(text) {
    cleared.add(current.id);
    storage.set(KEY, [...cleared]);
    NENGA.cracker();
    setTimeout(() => sound.play("clear"), 250);
    const left = remaining();
    $("clearText").textContent = text || "";
    $("clearNext").textContent = left === 0 ? "ぜんぶクリア！年賀状が届いたよ📮" : `のこり ${left} つ`;
    $("clearOk").textContent = left === 0 ? "年賀状をひらく" : "マップへ";
    $("clearOverlay").classList.add("show");
  }

  $("clearOk").addEventListener("click", () => {
    unmount();
    hideOverlays();
    if (remaining() === 0) openLetter();
    else goMap();
  });

  function onFail(text) {
    $("failText").textContent = text || "";
    $("failOverlay").classList.add("show");
  }

  $("failRetry").addEventListener("click", mount);
  $("failBack").addEventListener("click", () => {
    unmount();
    hideOverlays();
    goMap();
  });

  // ---------- 年賀状 ----------
  function openLetter() {
    $("letterStamps").innerHTML = games
      .map((g) => `<span class="mini-stamp" title="${g.name}">${g.icon}</span>`)
      .join("");
    show("letter");
    sound.bgm("haru");
    sound.play("fanfare");
    confetti();
  }

  $("letterBack").addEventListener("click", () => {
    $("confetti").innerHTML = "";
    goMap();
  });

  function confetti() {
    const box = $("confetti");
    box.innerHTML = "";
    const items = ["🎉", "🎊", "✨", "🧧", "🎍", "🐑", "🌸", "🍊"];
    for (let k = 0; k < 45; k++) {
      const s = document.createElement("span");
      s.textContent = items[k % items.length];
      s.style.left = Math.random() * 100 + "vw";
      s.style.animationDuration = 2.5 + Math.random() * 2.5 + "s";
      s.style.animationDelay = Math.random() * 1.5 + "s";
      box.appendChild(s);
    }
  }
})();
