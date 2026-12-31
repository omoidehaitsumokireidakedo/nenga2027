// 凧あげ：早坂の顔凧で、障害物をよけながらお年玉を3つ集める。ぶつかるとばんそうこう、3回で墜落
// セリフと声（同じ番号の文字と音声がセットで流れる。tools/make_voices.py で作ったもの）
const TAKO_LINES = (() => {
  const V = "sounds/tako/";
  return {
    start: [["高い～！", V + "start.m4a"]],
    spot: [["お年玉だ！", V + "spot.m4a"]],
    got: [["やったー！", V + "got.m4a"]],
    ouch: [["いてっ！", V + "ouch1.m4a"], ["いたーい！", V + "ouch2.m4a"]],
    fall: [["うわーーー！", V + "fall.m4a"]],
    clear: [["あけおめ～！", V + "clear.m4a"]],
  };
})();

NENGA.register({
  id: "tako",
  name: "凧あげ",
  icon: "🪁",
  bgm: "tako",
  short: "早坂凧でお年玉を3つ集めろ",
  // 「あそぶ」を押した時点で声を読み込んでおく
  preload: () => NENGA.sound.loadVoices(Object.values(TAKO_LINES).flat().map(([, f]) => f)),
  help: "早坂凧を飛ばして、お年玉を3つ集めろ！\n長押しで上昇、離すと下降。\n🐦 や 🌩️、地面にぶつかるとケガするぞ！\n3回ケガしたら墜落だ！",

  mount(root, api) {
    const { clamp } = NENGA;

    // ---------- 調整用の数字 ----------
    const GOAL = 3; // 集めるお年玉の数
    const ENV_EVERY = [5.5, 4.5]; // お年玉が出てくる間隔（秒）：[最初, 最後]
    const OBS_EVERY = [1.25, 0.7]; // 障害物が出てくる間隔（秒）：[最初, 最後]
    const SPEED = [0.42, 0.62]; // 流れる速さ（画面幅 / 秒）：[最初, 最後]
    const RAMP_SEC = 60; // この秒数で「最後」の難しさになる（お年玉を取っても上がる）
    const HIT_R = 0.3; // 凧の当たり判定の大きさ（凧の幅に対する割合。小さいほどやさしい）
    const LIVES = 3; // ぶつかってもいい回数（3回目で墜落）
    const INVINCIBLE = 1.5; // ぶつかった直後に無敵になる時間（秒）
    // ばんそうこうを貼る位置（凧の幅・高さに対する位置）と傾き。ぶつかった順に貼る
    const BANDAGES = [
      { x: -0.08, y: -0.24, rot: -0.5 }, // おでこ
      { x: 0.2, y: 0.08, rot: 0.6 }, // 右のほっぺ
      { x: -0.17, y: 0.12, rot: -0.7 }, // 左のほっぺ（落ちるときに見える）
    ];

    const fuji = new Image();
    fuji.src = "images/tako/fuji.webp";
    const fujiNight = new Image();
    fujiNight.src = "images/tako/fuji_night.webp";
    const ENV_IMG = new Image();
    ENV_IMG.src = "images/tako/otoshidama.webp";
    const ENV_RATIO = 143 / 200; // お年玉袋の画像の 幅 / 高さ

    const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    const TEXT_FONT = '"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Meiryo",sans-serif';

    root.innerHTML = `<div class="tk-wrap" data-el="wrap"><canvas data-el="cv"></canvas></div>`;
    const wrap = root.querySelector('[data-el="wrap"]');
    const cv = root.querySelector('[data-el="cv"]');
    const ctx = cv.getContext("2d");

    const kiteImg = new Image();
    kiteImg.src = "images/tako/kite.webp";
    const KITE_RATIO = 277 / 360; // 凧の画像の 幅 / 高さ

    const timers = [];
    const later = (fn, ms) => timers.push(setTimeout(fn, ms));
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    const lerp = (a, b, t) => a + (b - a) * t;

    let W = 0, H = 0, SIZE = 0, GROUND = 0;
    let state = "ready"; // ready / play / clear / over
    let holding = false;
    let elapsed = 0;
    let got = 0;
    let hits = 0; // ぶつかった回数
    let inv = 0; // 無敵の残り時間
    let kite = { x: 0, y: 0, vy: 0, rot: 0, vr: 0 };
    let obstacles = [];
    let envelopes = [];
    let sparks = [];
    let clouds = [];
    let stars = [];
    let obsT = 1.0;
    let envT = 2.5;
    let sun = 0; // 0 → 1 で初日の出が昇る
    let dawn = 0; // 空の明るさ（お年玉を取るたびに明るくなる）
    let bubble = null; // { text, until }
    let raf = 0;
    let last = performance.now();

    function resize() {
      const oldH = H;
      W = wrap.clientWidth;
      H = Math.round(Math.min(W * 1.35, window.innerHeight * 0.64));
      const dpr = window.devicePixelRatio || 1;
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      cv.style.height = H + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      SIZE = W * 0.17;
      GROUND = H * 0.07;
      kite.x = W * 0.3;
      kite.y = oldH ? (kite.y / oldH) * H : H * 0.45;
    }
    resize();
    window.addEventListener("resize", resize);

    for (let i = 0; i < 5; i++) clouds.push({ x: Math.random() * W, y: H * (0.1 + Math.random() * 0.55), s: 0.6 + Math.random() * 0.6 });
    for (let i = 0; i < 40; i++) stars.push({ x: Math.random() * W, y: Math.random() * H * 0.6, r: 0.6 + Math.random() * 1.2 });

    function say(key, ms = 1300) {
      const [text, file] = pick(TAKO_LINES[key]);
      bubble = { text, until: performance.now() + ms };
      if (file) api.sound.voice(file);
    }

    // ---------- 入力 ----------
    const press = (e) => {
      e.preventDefault();
      if (state === "ready") {
        state = "play";
        say("start");
      }
      holding = true;
    };
    const release = () => (holding = false);
    cv.addEventListener("pointerdown", press);
    cv.addEventListener("pointerup", release);
    cv.addEventListener("pointercancel", release);
    cv.addEventListener("pointerleave", release);
    cv.addEventListener("contextmenu", (e) => e.preventDefault());
    // iPhone の Safari は CSS の touch-action だけだと、すばやい2回タップで拡大してしまうことがある。
    // タッチの既定動作（拡大・スクロール・長押しメニュー）を止める。pointer イベントはそのまま届く
    const noZoom = (e) => e.preventDefault();
    wrap.addEventListener("touchstart", noZoom, { passive: false });
    wrap.addEventListener("touchend", noZoom, { passive: false });

    // ---------- 出現 ----------
    const level = () => clamp(elapsed / RAMP_SEC + got * 0.2, 0, 1); // 0 → 1 で難しくなる

    function addObstacle(y, x = W + SIZE) {
      const type = pick(["bird", "bird", "bird", "storm", "kite"]);
      obstacles.push({
        type,
        emoji: type === "bird" ? "🐦" : type === "storm" ? "🌩️" : "🪁",
        x,
        y,
        r: SIZE * (type === "storm" ? 0.42 : 0.32),
        mul: type === "bird" ? 1.2 : type === "storm" ? 0.85 : 1,
        ph: Math.random() * 6,
      });
    }

    // お年玉は「安全な場所だけ飛んでいては取れない」位置に出す：障害物のすぐそば、または上下の端
    function addEnvelope() {
      const top = H * 0.1, bottom = H - GROUND - SIZE * 0.6;
      const x = W + SIZE;
      let y;
      if (Math.random() < 0.5) {
        y = Math.random() < 0.5 ? top + SIZE * 0.2 : bottom - SIZE * 0.1;
        addObstacle(clamp(y + (y < H / 2 ? 1 : -1) * SIZE * 1.15, top, bottom), x + SIZE * 0.2);
      } else {
        y = lerp(top + SIZE, bottom - SIZE, Math.random());
        const side = Math.random() < 0.5 ? -1 : 1;
        addObstacle(y + side * SIZE * 1.1, x + SIZE * 0.1);
        if (level() > 0.45) addObstacle(y - side * SIZE * 1.25, x + SIZE * 0.6); // 後半は上下を挟む
      }
      envelopes.push({ x, y, r: SIZE * 0.32, ph: 0 });
      say("spot", 900);
    }

    // ---------- 更新 ----------
    function update(dt) {
      elapsed += dt;
      const k = level();
      const speed = W * lerp(SPEED[0], SPEED[1], k);

      if (state === "play") {
        const g = H * 1.1;
        const lift = H * 2.4;
        const vmax = H * 0.75;
        kite.vy = clamp(kite.vy + (holding ? g - lift : g) * dt, -vmax, vmax);
        kite.y += kite.vy * dt;
        const top = SIZE * 0.6, floor = H - GROUND - SIZE * 0.6;
        if (kite.y < top) { kite.y = top; kite.vy = 0; }
        if (kite.y > floor) {
          kite.y = floor;
          kite.vy = -H * 0.7; // 地面で跳ね返る
          if (inv <= 0) hurt();
          if (state !== "play") return;
        }
        inv -= dt;
        kite.rot = lerp(kite.rot, clamp(kite.vy / vmax, -1, 1) * 0.3, Math.min(1, dt * 8));

        obsT -= dt;
        if (obsT <= 0) {
          // お年玉の通り道は少し空ける
          let y, tries = 0;
          do {
            y = H * (0.08 + Math.random() * 0.75);
            tries++;
          } while (tries < 8 && envelopes.some((e) => e.x > W * 0.7 && Math.abs(e.y - y) < SIZE * 0.9));
          addObstacle(y);
          obsT = lerp(OBS_EVERY[0], OBS_EVERY[1], k) * (0.8 + Math.random() * 0.4);
        }
        envT -= dt;
        if (envT <= 0) {
          addEnvelope();
          envT = lerp(ENV_EVERY[0], ENV_EVERY[1], k);
        }
      } else if (state === "over") {
        // 糸が切れて、くるくる回りながら落ちる
        kite.vy += H * 1.6 * dt;
        kite.y += kite.vy * dt;
        kite.x -= W * 0.15 * dt;
        kite.rot += kite.vr * dt;
      } else if (state === "clear") {
        sun = Math.min(1, sun + dt * 0.6);
        kite.y = lerp(kite.y, H * 0.42, Math.min(1, dt * 2));
        kite.rot = lerp(kite.rot, Math.sin(elapsed * 3) * 0.15, Math.min(1, dt * 4));
      }

      const flow = state === "play" ? speed : speed * 0.3;
      for (const o of obstacles) {
        o.x -= flow * o.mul * dt;
        if (o.type === "bird") o.y += Math.sin((elapsed + o.ph) * 3) * H * 0.08 * dt;
      }
      for (const e of envelopes) {
        e.x -= flow * dt;
        e.ph += dt;
      }
      obstacles = obstacles.filter((o) => o.x > -SIZE);
      envelopes = envelopes.filter((e) => e.x > -SIZE && !e.taken);
      for (const c of clouds) {
        c.x -= flow * 0.25 * c.s * dt;
        if (c.x < -SIZE * 2) { c.x = W + SIZE; c.y = H * (0.1 + Math.random() * 0.55); }
      }
      for (const s of sparks) { s.x += s.vx * dt; s.y += s.vy * dt; s.vy += H * 0.8 * dt; s.life -= dt; }
      sparks = sparks.filter((s) => s.life > 0);
      dawn = lerp(dawn, state === "clear" ? 1 : got / GOAL * 0.75, Math.min(1, dt * 2));

      if (state !== "play") return;

      // お年玉を取る
      for (const e of envelopes) {
        if (Math.hypot(e.x - kite.x, e.y - kite.y) < SIZE * 0.45 + e.r) {
          e.taken = true;
          got++;
          api.sound.play("coin");
          api.vibrate(30);
          for (let i = 0; i < 14; i++) {
            const a = Math.random() * Math.PI * 2, v = H * (0.3 + Math.random() * 0.4);
            sparks.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - H * 0.2, life: 0.7 });
          }
          if (got >= GOAL) return clear();
          say("got", 900);
        }
      }
      // 障害物にぶつかる（無敵の間はすり抜ける）
      if (inv <= 0) {
        for (const o of obstacles) {
          if (Math.hypot(o.x - kite.x, o.y - kite.y) < SIZE * HIT_R + o.r * 0.75) {
            o.hit = true;
            return hurt();
          }
        }
      }
      obstacles = obstacles.filter((o) => !o.hit);
    }

    // ぶつかった：ばんそうこうを1枚貼る。3回目で墜落
    function hurt() {
      hits++;
      if (hits >= LIVES) return crash();
      inv = INVINCIBLE;
      api.sound.play("miss");
      api.vibrate(60);
      say("ouch", 900);
    }

    function crash() {
      state = "over";
      holding = false;
      kite.vy = -H * 0.3;
      kite.vr = (Math.random() < 0.5 ? -1 : 1) * 9;
      api.sound.play("boom");
      api.vibrate([60, 40, 120]);
      say("fall", 1500);
      later(() => api.fail(`お年玉 ${got} 個、ばんそうこう ${hits - 1} 枚で墜落…`), 1700);
    }

    function clear() {
      state = "clear";
      holding = false;
      obstacles.forEach((o) => (o.x += W)); // 障害物を画面の外へ
      api.sound.play("fanfare");
      say("clear", 2500);
      later(() => api.clear(`お年玉 ${GOAL} つゲット！`), 2200);
    }

    // ---------- 描画 ----------
    function emoji(ch, x, y, size, alpha = 1, rot = 0) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.font = `${size}px ${EMOJI_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    }

    // お年玉袋（h は高さ）
    function drawEnvelope(x, y, h, alpha = 1, rot = 0) {
      if (!ENV_IMG.complete || !ENV_IMG.naturalWidth) return emoji("🧧", x, y, h * 0.8, alpha, rot);
      const w = h * ENV_RATIO;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.drawImage(ENV_IMG, -w / 2, -h / 2, w, h);
      ctx.restore();
    }

    function text(str, x, y, size, color = "#2b1d14") {
      ctx.font = `bold ${size}px ${TEXT_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 5;
      ctx.strokeStyle = "rgba(255,255,255,.92)";
      ctx.strokeText(str, x, y);
      ctx.fillStyle = color;
      ctx.fillText(str, x, y);
    }

    const mix = (c1, c2, t) => `rgb(${c1.map((v, i) => Math.round(lerp(v, c2[i], t))).join(",")})`;

    function drawSky() {
      // 夜明け前（濃紺）→ 朝焼け → 朝
      const t = dawn;
      const topC = t < 0.6 ? mix([20, 30, 70], [70, 110, 190], t / 0.6) : mix([70, 110, 190], [110, 190, 245], (t - 0.6) / 0.4);
      const botC = t < 0.6 ? mix([70, 60, 110], [255, 170, 110], t / 0.6) : mix([255, 170, 110], [255, 236, 200], (t - 0.6) / 0.4);
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, topC);
      g.addColorStop(1, botC);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#fff";
      for (const s of stars) {
        ctx.globalAlpha = Math.max(0, 0.8 - t * 1.4);
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 初日の出：クリアすると富士山の横から昇る
      const sy = lerp(H - GROUND + SIZE, H * 0.28, sun);
      if (sun > 0) {
        const glow = ctx.createRadialGradient(W * 0.75, sy, 0, W * 0.75, sy, SIZE * 3);
        glow.addColorStop(0, "rgba(255,220,120,.9)");
        glow.addColorStop(1, "rgba(255,220,120,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = "#ff5a2c";
        ctx.beginPath();
        ctx.arc(W * 0.75, sy, SIZE * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // 富士山：夜明け前は暗い画像、明るくなるにつれて普通の画像を重ねていく
      const gy = H - GROUND;
      if (fuji.complete && fuji.naturalWidth) {
        const fw = W * 0.82, fh = (fw * fuji.naturalHeight) / fuji.naturalWidth;
        const fx = W * 0.6 - fw / 2, fy = gy - fh + 2;
        if (t < 1 && fujiNight.complete) ctx.drawImage(fujiNight, fx, fy, fw, fh);
        ctx.globalAlpha = t;
        ctx.drawImage(fuji, fx, fy, fw, fh);
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = mix([40, 70, 40], [124, 179, 66], t);
      ctx.fillRect(0, gy, W, GROUND);

      for (const c of clouds) emoji("☁️", c.x, c.y, SIZE * 1.1 * c.s, 0.35 + t * 0.4);
    }

    // ばんそうこう（凧の上に貼る）
    function drawBandage(x, y, w, rot) {
      const h = w * 0.34;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = "#f1c393";
      ctx.strokeStyle = "rgba(120,70,30,.6)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-w / 2, -h / 2, w, h, h / 2);
      else ctx.rect(-w / 2, -h / 2, w, h);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fbe3c8"; // 真ん中のガーゼ
      ctx.fillRect(-w * 0.16, -h * 0.36, w * 0.32, h * 0.72);
      ctx.fillStyle = "rgba(120,70,30,.35)";
      for (const dx of [-0.34, -0.26, 0.26, 0.34]) {
        for (const dy of [-0.15, 0.15]) {
          ctx.beginPath();
          ctx.arc(w * dx, h * dy, 1.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 早坂凧（六角凧の画像）と、2本のしっぽ
    function drawKite(now) {
      const kh = SIZE * 1.35, kw = kh * KITE_RATIO;
      const blink = inv > 0 && state === "play" && Math.floor(now / 90) % 2 === 0;
      ctx.save();
      ctx.translate(kite.x, kite.y);
      ctx.rotate(kite.rot);
      ctx.globalAlpha = blink ? 0.35 : 1;

      // しっぽ（下の角から後ろへなびく）
      for (const side of [-1, 1]) {
        ctx.strokeStyle = side < 0 ? "#c8102e" : "#d4a017";
        ctx.lineWidth = 3;
        ctx.beginPath();
        const sx = side * kw * 0.12, sy = kh * 0.47;
        ctx.moveTo(sx, sy);
        for (let i = 1; i <= 12; i++) {
          const t = i / 12;
          ctx.lineTo(sx - kw * 1.7 * t, sy + kh * 0.45 * t + Math.sin(now / 160 + i * 0.9 + side) * kw * 0.12 * t);
        }
        ctx.stroke();
      }

      if (kiteImg.complete && kiteImg.naturalWidth) ctx.drawImage(kiteImg, -kw / 2, -kh / 2, kw, kh);
      for (let i = 0; i < Math.min(hits, BANDAGES.length); i++) {
        const b = BANDAGES[i];
        drawBandage(b.x * kw, b.y * kh, kw * 0.42, b.rot);
      }
      ctx.restore();

      // 糸（落ちているときは切れて表示しない）
      if (state !== "over") {
        ctx.strokeStyle = "rgba(255,255,255,.7)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(kite.x - SIZE * 0.5, kite.y + SIZE * 0.1); // 凧の左の竹から
        ctx.quadraticCurveTo(W * 0.1, H * 0.9, -10, H + 10);
        ctx.stroke();
      }

      // 吹き出し
      if (bubble && now < bubble.until) {
        ctx.font = `bold ${Math.max(13, W * 0.04)}px ${TEXT_FONT}`;
        const tw = ctx.measureText(bubble.text).width;
        const bx = clamp(kite.x + SIZE * 0.55, 6, W - tw - 26), by = kite.y - SIZE * 0.95;
        ctx.fillStyle = "#fff";
        ctx.strokeStyle = "#2b1d14";
        ctx.lineWidth = 2;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(bx, by, tw + 20, 28, 14);
        else ctx.rect(bx, by, tw + 20, 28); // 古いブラウザ
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#2b1d14";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(bubble.text, bx + 10, by + 14);
      }
    }

    function draw(now) {
      drawSky();

      for (const e of envelopes) {
        // 光る輪っかで目立たせる
        const pulse = 1 + Math.sin(e.ph * 6) * 0.12;
        ctx.strokeStyle = "rgba(255,215,90,.9)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r * 1.35 * pulse, 0, Math.PI * 2);
        ctx.stroke();
        drawEnvelope(e.x, e.y, e.r * 2.2, 1, Math.sin(e.ph * 4) * 0.12);
      }
      for (const o of obstacles) emoji(o.emoji, o.x, o.y, o.r * 2.3);

      drawKite(now);

      ctx.fillStyle = "#ffd54a";
      for (const s of sparks) {
        ctx.globalAlpha = Math.max(0, s.life / 0.7);
        ctx.fillRect(s.x - 3, s.y - 3, 6, 6);
      }
      ctx.globalAlpha = 1;

      // お年玉のカウンター
      for (let i = 0; i < GOAL; i++) drawEnvelope(22 + i * 30, 26, 32, i < got ? 1 : 0.3);
      // のこりのケガできる回数
      for (let i = 0; i < LIVES; i++) emoji(i < LIVES - hits ? "❤️" : "🩹", W - 24 - i * 28, 24, 20, i < LIVES - hits ? 1 : 0.8);

      if (state === "ready") {
        text("長押しで上昇・離すと下降", W / 2, H * 0.42, Math.max(14, W * 0.045));
        text("タップでスタート", W / 2, H * 0.5, Math.max(18, W * 0.06), "#c8102e");
      } else if (state === "clear") {
        text("あけましておめでとう！", W / 2, H * 0.18, Math.max(20, W * 0.065), "#c8102e");
      }
    }

    function frame(now) {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      if (state !== "ready") update(dt);
      draw(now);
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      timers.forEach(clearTimeout);
    };
  },
});
