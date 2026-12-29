// だるま落とし（重箱版）：重箱のてっぺんから降りられない早坂を、下の段を抜いて助ける
(() => {
  const BOXES = 7; // 重箱の段数
  const METER_PER_BOX = 1.5; // 1段あたりの高さ（表示用）
  const ZONE_START = 30; // 1段目のゾーンの幅（ゲージ幅に対する %）
  const ZONE_END = 12; // 最後の段のゾーンの幅
  const SPEED_START = 70; // 1段目の針の速さ（ゲージ幅 % / 秒）
  const SPEED_END = 165;
  const PERFECT = 0.35; // ゾーンの中央この割合に当てると「ナイス！」

  // 声と吹き出し。同じ番号のセリフと音声がセットで流れる（tools/make_voices.py で作ったもの）
  const V = "sounds/daruma/";
  const LINES = {
    help: [["助けて～！", V + "help1.m4a"], ["降りられない～！", V + "help2.m4a"], ["高いよ～！", V + "help3.m4a"]],
    hurry: [["早く～！", V + "hurry.m4a"]],
    nice: [["よしっ！", V + "nice1.m4a"]],
    oops: [["うわっ！", V + "oops.m4a"]],
    fall: [["ぎゃーーー！", V + "fall.m4a"]],
    thanks: [["ありがとう！！", V + "thanks.m4a"]],
  };
  const NICE_RATE = 0.4; // 段を抜いたときに「よしっ！」と言う確率

  // 早坂の写真（tools/make_hero.py で切り抜いたもの）
  const HERO_DIR = "images/hero/";
  const FIRST_POSE = "help1"; // 7段のときは必ずこれ
  const RANDOM_POSES = ["help1", "help2", "help3"]; // 以降はランダム＋左右反転
  ["help1", "help2", "help3", "clear", "fail"].forEach((n) => (new Image().src = HERO_DIR + n + ".png"));
  new Image().src = HERO_DIR + "clear_big.webp"; // クリア時に画面いっぱいに出す

  // 重箱の見た目：黒と朱の漆を交互に、柄と紋を変えていく
  const PATTERNS = ["shippo", "asanoha", "seigaiha", "kikko"];
  const MON = ["寿", "福", "", "祝", "", "吉", ""];
  const OSECHI = ["🦐", "🍥", "🐟", "🥕", "🍡", "🌸", "🟡"];

  NENGA.register({
    id: "daruma",
    name: "だるま落とし",
    icon: "🍱",
    bgm: "daruma",
    short: "重箱のてっぺんから助け出せ",
    // 「あそぶ」を押した時点で声を読み込んでおく（最初の「助けて～」に間に合わせる）
    preload: () => NENGA.sound.loadVoices(Object.values(LINES).flat().map(([, f]) => f)),
    help: "重箱のてっぺんから降りられなくなった早坂を助けろ！\n針が緑に入ったら「カーン！」で一番下の段を抜け！\n1回でもミスったら落ちるぞ！",

    mount(root, api) {
      root.innerHTML = `
        <div class="hud">
          <div>地上まで あと <span data-el="height"></span>m</div>
          <div class="hud-right">のこり <span data-el="left"></span> 段</div>
        </div>
        <div class="dr-stage" data-el="stage" style="--boxes:${BOXES}">
          <div class="dr-sky" data-el="sky">
            <span class="dr-cloud" style="left:8%;top:6%">☁️</span>
            <span class="dr-cloud" style="left:72%;top:16%;font-size:2.2rem">☁️</span>
            <span class="dr-cloud" style="left:20%;top:34%;font-size:1.6rem">🕊️</span>
            <span class="dr-cloud" style="left:78%;top:48%">☁️</span>
          </div>
          <div class="dr-ground"></div>
          <div class="dr-stack" data-el="stack">
            <div class="dr-hero" data-el="hero">
              <div class="dr-bubble" data-el="bubble"></div>
              <img class="dr-hero-img" data-el="heroImg" src="${HERO_DIR}${FIRST_POSE}.png" alt="早坂" draggable="false">
            </div>
            ${Array.from({ length: BOXES }, (_, i) => `
              <div class="jb-box ${i % 2 ? "shu" : "kuro"} jb-${PATTERNS[i % PATTERNS.length]}">
                ${MON[i] ? `<span class="jb-mon">${MON[i]}</span>` : ""}
              </div>`).join("")}
          </div>
          <div class="dr-hammer" data-el="hammer">🔨</div>
          <div class="dr-pop" data-el="pop"></div>
        </div>
        <div class="dr-gauge">
          <div class="dr-zone" data-el="zone"><div class="dr-perfect"></div></div>
          <div class="dr-needle" data-el="needle"></div>
        </div>
        <div class="controls">
          <button class="btn primary big" data-el="hit">カーン！</button>
        </div>`;
      const q = (n) => root.querySelector(`[data-el="${n}"]`);
      const stage = q("stage");
      const stack = q("stack");
      const hero = q("hero");
      const bubble = q("bubble");
      const needle = q("needle");
      const zone = q("zone");
      const hammer = q("hammer");
      const pop = q("pop");
      const sky = q("sky");

      // スクロールしなくても、重箱・ゲージ・ボタンが収まるように重箱1段の高さを決める
      // （ステージの高さ = 1段 ×（段数 + 早坂 3.2 段分）+ 68px。ゲージとボタンの段で 130px）
      function fit() {
        const avail = NENGA.spaceBelow(stage) - 130 - 20;
        const bh = Math.max(13, Math.min(34, (avail - 68) / (BOXES + 3.2)));
        stage.style.setProperty("--bh", bh + "px");
      }
      fit();
      window.addEventListener("resize", fit);
      const heroImg = q("heroImg");

      // ポーズを変える。同じポーズ・同じ向きが続かないようにする
      let poseKey = FIRST_POSE + ":0";
      function setPose(name, flip = false) {
        heroImg.src = HERO_DIR + name + ".png";
        heroImg.classList.toggle("flip", flip);
        poseKey = name + ":" + (flip ? 1 : 0);
      }
      function randomPose() {
        let name, flip;
        do {
          name = RANDOM_POSES[Math.floor(Math.random() * RANDOM_POSES.length)];
          flip = Math.random() < 0.5;
        } while (name + ":" + (flip ? 1 : 0) === poseKey);
        setPose(name, flip);
      }

      const timers = [];
      const later = (fn, ms) => timers.push(setTimeout(fn, ms));

      let left = BOXES;
      let pos = 0;
      let dir = 1;
      let speed = SPEED_START;
      let zoneC = 50;
      let zoneW = ZONE_START;
      let busy = false;
      let over = false;
      let raf = 0;
      let last = performance.now();
      const startAt = performance.now();
      let lastAction = startAt;
      let lastLine = 0;

      function updateHud() {
        q("left").textContent = left;
        q("height").textContent = (left * METER_PER_BOX).toFixed(1);
      }
      function drawZone() {
        zone.style.left = zoneC - zoneW / 2 + "%";
        zone.style.width = zoneW + "%";
      }
      updateHud();
      drawZone();

      // ---------- 早坂のセリフ ----------
      const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
      function say(key, ms = 1400) {
        const [text, file] = pick(LINES[key]);
        bubble.textContent = text;
        bubble.classList.remove("show");
        void bubble.offsetWidth;
        bubble.classList.add("show");
        clearTimeout(say.t);
        say.t = setTimeout(() => bubble.classList.remove("show"), ms);
        lastLine = performance.now();
        if (file) api.sound.voice(file);
      }
      api.sound.loadVoices(Object.values(LINES).flat().map(([, f]) => f));
      later(() => say("help"), 600);

      // ---------- ゲージ ----------
      function frame(t) {
        const dt = Math.min(0.05, (t - last) / 1000);
        last = t;
        if (!over) {
          pos += dir * speed * dt;
          if (pos > 100) { pos = 100; dir = -1; }
          if (pos < 0) { pos = 0; dir = 1; }
          needle.style.left = pos + "%";
          // しばらく操作がないと助けを呼ぶ。時間がかかると焦りだす
          if (t - lastAction > 3500 && t - lastLine > 3500) {
            if (left < BOXES) randomPose();
            say(t - startAt > 12000 ? "hurry" : "help");
          }
        }
        raf = requestAnimationFrame(frame);
      }
      raf = requestAnimationFrame(frame);

      function showPop(text) {
        pop.textContent = text;
        pop.classList.remove("show");
        void pop.offsetWidth;
        pop.classList.add("show");
      }

      // 抜けた重箱からおせちが飛び散る
      function scatter(box) {
        const sr = stage.getBoundingClientRect();
        const br = box.getBoundingClientRect();
        for (let i = 0; i < 8; i++) {
          const s = document.createElement("span");
          s.className = "jb-osechi";
          s.textContent = pick(OSECHI);
          s.style.left = br.left - sr.left + br.width * (0.3 + Math.random() * 0.6) + "px";
          s.style.top = br.top - sr.top + "px";
          s.style.setProperty("--dx", 40 + Math.random() * 120 + "px");
          s.style.setProperty("--dy", -(30 + Math.random() * 70) + "px");
          s.style.setProperty("--r", (Math.random() - 0.5) * 720 + "deg");
          stage.appendChild(s);
          later(() => s.remove(), 1000);
        }
      }

      function hit() {
        if (busy || over) return;
        busy = true;
        lastAction = performance.now();
        later(() => (busy = false), 420);

        hammer.classList.remove("swing");
        void hammer.offsetWidth;
        hammer.classList.add("swing");

        const off = Math.abs(pos - zoneC);
        if (off > zoneW / 2) return fail();

        // 成功：一番下の重箱を抜く
        const boxes = stack.querySelectorAll(".jb-box");
        const bottom = boxes[boxes.length - 1];
        scatter(bottom);
        bottom.classList.add("fly");
        later(() => bottom.remove(), 450);
        left--;
        updateHud();
        api.sound.play("hit");
        api.vibrate(20);
        if (left > 0) randomPose();
        hero.classList.remove("bounce");
        void hero.offsetWidth;
        hero.classList.add("bounce");
        sky.style.transform = `translateY(${-(BOXES - left) * 9}%)`; // 雲が上に流れて、下りている感じを出す
        showPop(off <= (zoneW / 2) * PERFECT ? "ナイス！" : "セーフ…！");
        if (left > 0 && Math.random() < NICE_RATE) say("nice", 900);

        if (left === 0) {
          over = true;
          later(() => {
            setPose("clear");
            hero.classList.add("land");
          }, 450);
          later(showBigWin, 1100);
          return;
        }
        // 段が減るほど難しく
        const k = (BOXES - left) / (BOXES - 1);
        speed = SPEED_START + (SPEED_END - SPEED_START) * k;
        zoneW = ZONE_START + (ZONE_END - ZONE_START) * k;
        zoneC = 15 + Math.random() * 70;
        drawZone();
      }

      // クリア：画面いっぱいに早坂を出す。クリア画面はこの裏で開いておき、
      // タップか数秒で早坂が消えると見えるようにする（クラッカーは早坂の上で鳴る）
      let bigWin = null;
      function showBigWin() {
        bigWin = document.createElement("div");
        bigWin.className = "dr-bigwin";
        bigWin.innerHTML = `
          <div class="dr-bigwin-text">ありがとう！！</div>
          <img src="${HERO_DIR}clear_big.webp" alt="助かった早坂" draggable="false">`;
        document.body.appendChild(bigWin);
        say("thanks", 2000);
        api.clear(`${(BOXES * METER_PER_BOX).toFixed(1)}m 下ろして救出成功！`);
        const close = () => {
          if (!bigWin) return;
          const el = bigWin;
          bigWin = null;
          el.classList.add("out");
          setTimeout(() => el.remove(), 400);
        };
        bigWin.addEventListener("pointerdown", close);
        later(close, 3200);
      }

      // 1回でもミスしたら落ちる
      function fail() {
        over = true;
        api.sound.play("miss");
        api.vibrate([60, 40, 120]);
        stack.classList.add("wobble");
        setPose("fail", Math.random() < 0.5);
        showPop("ぐらっ…");
        say("oops", 500);
        later(() => {
          say("fall", 1500);
          hero.classList.add("fall");
          api.sound.play("boom");
        }, 450);
        later(() => api.fail(`あと ${(left * METER_PER_BOX).toFixed(1)}m だったのに…早坂が落ちちゃった`), 1700);
      }

      q("hit").addEventListener("pointerdown", (e) => {
        e.preventDefault();
        hit();
      });
      stage.addEventListener("pointerdown", hit);

      return () => {
        cancelAnimationFrame(raf);
        timers.forEach(clearTimeout);
        clearTimeout(say.t);
        if (bigWin) bigWin.remove();
        window.removeEventListener("resize", fit);
      };
    },
  });
})();
