// 羽根つき：早坂と3点先取の勝負。点を取られた早坂の顔には墨が増えていく
// 試合中の写真はだるま落としのポーズを流用。降参と勝ち誇りだけ専用の写真
(() => {
  // ---------- 調整用の数字 ----------
  const WIN_POINTS = 3;
  const PADDLE_Y = 86; // 羽子板の高さ（コートの高さに対する %）
  const PADDLE_W = 30; // 羽子板の幅（コートの幅に対する %）
  const HIT_TOL = 1.35; // 羽子板の端からどれだけはみ出しても打てたことにするか（1 = ぴったり）
  const OPP_Y = 22; // 早坂が羽根を打つ高さ
  const OPP_REACH = 10; // 早坂の手が届く範囲（左右 %）
  const OPP_SPEED = 70; // 早坂の足の速さ（コート幅 % / 秒）
  const OPP_REACT = 260; // 早坂が動き出すまでの時間（ミリ秒）
  const CATCH_UP = 0.25; // こちらが負けているとき、点差 1 点につき早坂を弱くする割合
  // 墨ぬりのタイミング（ミリ秒）：「くそー！」→ アップ → ゆっくり落書きしながら「やめてー！」
  const INK_SHOW = 1500; // 点を取られてからアップが出るまで（「くそー！」を聞かせる）
  const INK_START = 500; // アップが出てから筆が動き出すまで
  // 線1本を描く時間は INK の stroke で墨ごとに決める
  const INK_GAP = 250; // 2本目の線までの間
  const INK_HOLD = 900; // 描き終わってから消えるまで
  const MATCH_POINT = 0.9; // あと1点で勝てるときの早坂の本気度（小さいほど強い。1 = 普段どおり）
  const MY_SHOT_T = 950; // 自分の返球が早坂に届くまで（ミリ秒）。端で打つほど速くなる
  const OPP_SHOT_T0 = 1700; // 早坂の返球（ラリー最初）
  const OPP_SHOT_TMIN = 950; // 早坂の返球（ラリーが続いたときの最速）
  const OPP_SHOT_STEP = 60; // ラリー1回ごとに早坂の返球が速くなる量（ミリ秒）
  const OPP_AIM = [12, 3, 32]; // 早坂がこちらから離して打つ距離：[最初, ラリー1回ごとの増加, 最大]（%）
  const OPP_SWAY = 8; // 早坂の羽根が左右に揺れる大きさ（%）

  // 写真
  const HERO_DIR = "images/hero/";
  const POSES = {
    ready: "help3", // 構え
    hit: "help2", // 打つ瞬間
    scored: "clear", // 早坂が点を取った
    conceded: "help1", // 早坂が点を取られた
    lose: "hane_lose", // 早坂の負け（プレイヤーの勝ち）：降参
    win: "hane_win", // 早坂の勝ち：勝ち誇る
  };
  // セリフと声（同じ番号の文字と音声がセットで流れる。tools/make_voices.py で作ったもの）
  const V = "sounds/hane/";
  const LINES = {
    start: [["勝負だ！", V + "start.m4a"]],
    serve: [["いくぞ！", V + "serve1.m4a"], ["それっ！", V + "serve2.m4a"]],
    hit: [["ほいっ！", V + "hit1.m4a"], ["おりゃ！", V + "hit2.m4a"]],
    scored: [["よっしゃー！", V + "scored.m4a"]],
    conceded: [["くそー！", V + "conceded1.m4a"], ["うわー！", V + "conceded2.m4a"]],
    ink: [["やめてー！", V + "ink.m4a"]],
    matchpoint: [["ここからが本番だ！", V + "matchpoint.m4a"]],
    lose: [["まいった！", V + "lose.m4a"]],
    win: [["俺の勝ち～！", V + "win.m4a"]],
  };
  const FACES = window.HERO_FACES || {};
  const HANDS = window.HERO_HANDS || {}; // 羽子板を持たせる手の位置と向き

  // 早坂の顔に描く墨。位置と大きさは顔の枠に対する %（1点目 → 2点目 → 3点目）
  // stroke は線1本を描く時間（ミリ秒）
  const INK = [
    { name: "ほっぺに×", stroke: 600, left: 6, top: 50, width: 38, box: "0 0 40 40", paths: ["M6 6 L34 34", "M34 6 L6 34"] },
    { name: "目のまわりに丸", stroke: 1300, left: 52, top: 18, width: 42, box: "0 0 40 40", paths: ["M20 6 A14 14 0 1 1 19.9 6"] },
    { name: "ちょびひげ", stroke: 600, left: 15, top: 63, width: 70, box: "0 0 70 24", paths: ["M35 8 Q20 2 6 16", "M35 8 Q50 2 64 16"] },
  ];
  // draw = true のときは、線を1本ずつゆっくり描くアニメーションにする
  const inkSvg = (m, draw = false) =>
    `<svg class="ink${draw ? " draw" : ""}" style="left:${m.left}%;top:${m.top}%;width:${m.width}%" viewBox="${m.box}">` +
    m.paths
      .map((d, i) => {
        const t = draw
          ? ` style="animation-delay:${(INK_START + i * (m.stroke + INK_GAP)) / 1000}s;animation-duration:${m.stroke / 1000}s"`
          : "";
        return `<path pathLength="1" d="${d}"${t}/>`;
      })
      .join("") +
    `</svg>`;
  const drawTime = (m) => m.paths.length * m.stroke + (m.paths.length - 1) * INK_GAP;
  const closeupTime = (m) => INK_START + drawTime(m) + INK_HOLD + 400;
  const CLOSEUP_IMG = "images/face_closeup.webp";
  new Image().src = CLOSEUP_IMG;

  NENGA.register({
    id: "hane",
    name: "羽根つき",
    icon: "🏸",
    bgm: "hane",
    short: "早坂と3点先取の勝負",
    preload: () => NENGA.sound.loadVoices(Object.values(LINES).flat().map(([, f]) => f)),
    help: "早坂と羽根つき勝負だ！！\n指を左右に動かして羽子板で打ち返せ！羽子板の端で打つと鋭い球になるぞ！\n先に3点取ったら勝ち！",

    mount(root, api) {
      const { clamp } = NENGA;
      root.innerHTML = `
        <div class="hud hn-hud">
          <div class="hn-side">あなた <span data-el="myScore"></span></div>
          <div class="hn-side right">
            <span class="hn-avatar" data-el="avatar"><img src="images/flying_face.png" alt=""><span class="hn-avatar-ink" data-el="avatarInk"></span></span>
            早坂 <span data-el="oppScore"></span>
          </div>
        </div>
        <div class="hn-court" data-el="court">
          <div class="hn-opp" data-el="opp">
            <div class="hn-opp-body" data-el="oppBody">
              <img data-el="oppImg" alt="早坂" draggable="false">
              <img class="hn-opp-paddle" data-el="oppPaddle" src="images/hane/paddle_opp.webp" alt="" draggable="false">
              <div class="hn-face-ink" data-el="faceInk"></div>
            </div>
            <div class="hn-bubble" data-el="bubble"></div>
          </div>
          <div class="hn-shuttle" data-el="shuttle"><img src="images/hane/shuttle.webp" alt="羽根" draggable="false"></div>
          <div class="hn-paddle" data-el="paddle"><img src="images/hane/paddle.webp" alt="羽子板" draggable="false"></div>
          <div class="hn-pop" data-el="pop"></div>
          <div class="hn-msg" data-el="msg"></div>
        </div>`;
      const q = (n) => root.querySelector(`[data-el="${n}"]`);
      const court = q("court");
      const shuttle = q("shuttle");
      const paddle = q("paddle");
      const opp = q("opp");
      const oppBody = q("oppBody");
      const oppImg = q("oppImg");
      const faceInk = q("faceInk");
      const oppPaddle = q("oppPaddle");
      const bubble = q("bubble");
      const pop = q("pop");
      const msg = q("msg");
      paddle.style.width = PADDLE_W + "%";

      const timers = [];
      const later = (fn, ms) => timers.push(setTimeout(fn, ms));
      const pick = (a) => a[Math.floor(Math.random() * a.length)];

      let my = 0; // 自分の得点
      let them = 0; // 早坂の得点
      let rally = 0;
      let state = "idle"; // idle / serveWait / toOpp / toMe / falling / point / over
      let px = 50; // 羽子板の位置
      let ox = 50; // 早坂の位置
      let oppTarget = 50;
      let reactAt = 0;
      let shot = null; // { x0, y0, x1, y1, t0, T, sway }
      const sh = { x: 50, y: OPP_Y };
      const prev = { x: 50, y: OPP_Y };
      let rot = 0;
      let raf = 0;
      let last = performance.now();
      let poseTimer = 0;

      // ---------- 表示 ----------
      const dots = (n) => "●".repeat(n) + "○".repeat(WIN_POINTS - n);
      function drawScore() {
        q("myScore").textContent = dots(my);
        q("oppScore").textContent = dots(them);
      }
      drawScore();

      function setPose(key, ms) {
        const name = POSES[key];
        oppImg.src = HERO_DIR + name + ".png";
        const f = FACES[name];
        if (f) {
          Object.assign(faceInk.style, {
            left: f.x - f.w / 2 + "%",
            top: f.y - f.h / 2 + "%",
            width: f.w + "%",
            height: f.h + "%",
          });
        }
        // 羽子板を手に持たせる（握る位置を手に合わせ、腕の向きに傾ける）
        const h = HANDS[name];
        oppPaddle.hidden = !h;
        if (h) {
          oppPaddle.style.left = h.x + "%";
          oppPaddle.style.top = h.y + "%";
          oppPaddle.style.transform = `translate(-50%, -92%) rotate(${h.angle}deg)`;
        }
        clearTimeout(poseTimer);
        if (ms) poseTimer = setTimeout(() => setPose("ready"), ms);
      }
      setPose("ready");
      Object.values(POSES).forEach((n) => (new Image().src = HERO_DIR + n + ".png"));
      ["lose", "win"].forEach((k) => (new Image().src = HERO_DIR + POSES[k] + "_big.webp"));

      function say(key, ms = 1100) {
        const [text, file] = pick(LINES[key]);
        bubble.textContent = text;
        bubble.classList.remove("show");
        void bubble.offsetWidth;
        bubble.classList.add("show");
        clearTimeout(say.t);
        say.t = setTimeout(() => bubble.classList.remove("show"), ms);
        if (file) api.sound.voice(file);
      }

      function showPop(text) {
        pop.textContent = text;
        pop.classList.remove("show");
        void pop.offsetWidth;
        pop.classList.add("show");
      }

      // 早坂の顔に墨を1つ足す（全身写真と、上の顔アイコンの両方）
      function addInk() {
        const m = INK[my - 1];
        if (!m) return;
        // 全身写真と顔アイコンには、アップで描き終わったころに足す
        later(() => {
          faceInk.insertAdjacentHTML("beforeend", inkSvg(m));
          q("avatarInk").insertAdjacentHTML("beforeend", inkSvg(m));
        }, INK_SHOW + INK_START + drawTime(m));
        later(() => {
          q("avatar").classList.remove("hit");
          void q("avatar").offsetWidth;
          q("avatar").classList.add("hit");
        }, INK_SHOW + INK_START + drawTime(m));
      }

      // 早坂の顔をアップにして、筆で墨をぬる
      function closeup() {
        const m = INK[my - 1];
        if (!m) return;
        const c = document.createElement("div");
        c.className = "hn-closeup";
        c.innerHTML = `
          <div class="hn-closeup-face">
            <img src="${CLOSEUP_IMG}" alt="" draggable="false">
            <div class="hn-closeup-ink">${INK.slice(0, my - 1).map((x) => inkSvg(x)).join("")}${inkSvg(m, true)}</div>
            <span class="hn-brush" style="--bx:${m.left}%;--by:${m.top}%;--dx:${m.width * 0.9}%;--dy:${m.width * 0.5}%;animation-duration:${drawTime(m) / 1000}s;animation-delay:${INK_START / 1000}s">🖌️</span>
          </div>`;
        court.appendChild(c);
        // 筆が動き出すと同時に「やめてー！」。「シュッ」は線1本につき1回（線が1本だけの○は途中でもう1回）
        later(() => say("ink", drawTime(m)), INK_START);
        m.paths.forEach((_, i) => later(() => api.sound.play("brush"), INK_START + i * (m.stroke + INK_GAP)));
        if (m.paths.length === 1) later(() => api.sound.play("brush"), INK_START + m.stroke / 2);
        const total = closeupTime(m);
        later(() => c.classList.add("out"), total - 400);
        later(() => c.remove(), total);
      }

      // 自分が点を取られたら、画面に墨が飛んでくる
      function splatter() {
        const s = document.createElement("div");
        s.className = "hn-splat";
        s.style.left = 15 + Math.random() * 60 + "%";
        s.style.top = 35 + Math.random() * 35 + "%";
        court.appendChild(s);
        later(() => s.remove(), 1400);
      }

      // ---------- 羽根の動き ----------
      function launch(x0, y0, x1, y1, T, sway = 0) {
        shot = { x0, y0, x1, y1, t0: performance.now(), T, sway };
      }

      // 早坂の弱さ（1 = 普段どおり、大きいほど遅い）。こちらが負けているときだけ早坂を弱くし、
      // こちらがあと1点で勝てるときは早坂が本気を出す
      const handicap = () =>
        clamp(1 + CATCH_UP * (them - my), 1, 1.45) * (my >= WIN_POINTS - 1 ? MATCH_POINT : 1);

      // 早坂のサーブ／返球
      function oppShoot() {
        rally++;
        setPose("hit", 350);
        if (state !== "idle" && Math.random() < 0.3) say("hit", 700);
        api.sound.play("pon");
        // 自分のいない側を狙う。ラリーが続くほど遠く・速く
        const away = px < 50 ? 1 : -1;
        const dist = Math.min(OPP_AIM[0] + rally * OPP_AIM[1], OPP_AIM[2]) * (Math.random() < 0.75 ? 1 : -0.5);
        const x1 = clamp(px + away * dist + (Math.random() - 0.5) * 12, 6, 94);
        const T = Math.max(OPP_SHOT_TMIN, (OPP_SHOT_T0 - rally * OPP_SHOT_STEP) * handicap());
        launch(ox, OPP_Y, x1, PADDLE_Y, T, (Math.random() - 0.5) * 2 * OPP_SWAY);
        state = "toMe";
      }

      // 自分の返球：羽子板のどこに当たったかで方向と速さが決まる
      function myShoot(offset) {
        api.sound.play("hit");
        api.vibrate(15);
        paddle.classList.remove("swing");
        void paddle.offsetWidth;
        paddle.classList.add("swing");
        const x1 = clamp(sh.x + offset * 62 + (Math.random() - 0.5) * 8, 5, 95);
        const T = MY_SHOT_T - Math.abs(offset) * 300;
        launch(sh.x, PADDLE_Y, x1, OPP_Y, T);
        // 早坂は少し遅れて落下地点へ走り出す
        oppTarget = x1;
        reactAt = performance.now() + OPP_REACT * handicap();
        state = "toOpp";
      }

      function frame(now) {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;

        // 早坂の移動
        if (state === "toOpp" && now >= reactAt) {
          const v = OPP_SPEED / handicap();
          const d = oppTarget - ox;
          ox += Math.sign(d) * Math.min(Math.abs(d), v * dt);
          oppBody.classList.toggle("flip", d < -0.5);
        } else if (state === "toMe") {
          ox += (50 - ox) * Math.min(1, dt * 1.2); // 真ん中に戻る
        }
        opp.style.left = ox + "%";
        bubble.classList.toggle("left", ox > 55); // 画面の端で吹き出しが切れないように

        if (shot && (state === "toOpp" || state === "toMe" || state === "falling")) {
          const p = (now - shot.t0) / shot.T;
          // 自分に向かう羽根はだんだん速く、早坂に向かう羽根はだんだん遅く
          const e = state === "toMe" ? 0.6 * p + 0.4 * p * p : state === "toOpp" ? 1 - (1 - p) * (1 - p) : p;
          sh.x = clamp(shot.x0 + (shot.x1 - shot.x0) * p + Math.sin(Math.min(p, 1) * Math.PI) * shot.sway, 3, 97);
          sh.y = shot.y0 + (shot.y1 - shot.y0) * e;
          if (p >= 1 && state === "toMe") judgeMe();
          else if (p >= 1 && state === "toOpp") judgeOpp();
          else if (state === "falling" && p >= 1) endPoint();
        } else if (state === "serveWait") {
          sh.x = px;
          sh.y = PADDLE_Y - 7;
        } else if (state === "idle") {
          sh.x = ox;
          sh.y = OPP_Y + 4;
        }

        // 羽根の向き：玉（画像の下側）が進む方向を向くように回す
        const dxPx = (sh.x - prev.x) * court.clientWidth;
        const dyPx = (sh.y - prev.y) * court.clientHeight;
        if (Math.hypot(dxPx, dyPx) > 2) {
          const target = (Math.atan2(-dxPx, dyPx) * 180) / Math.PI;
          let d = target - rot;
          d -= Math.round(d / 360) * 360; // 近い方向に回す
          rot += d * Math.min(1, dt * 14);
        } else if (state === "serveWait" || state === "idle") {
          rot += (0 - rot) * Math.min(1, dt * 8);
        }
        prev.x = sh.x;
        prev.y = sh.y;
        shuttle.style.left = sh.x + "%";
        shuttle.style.top = sh.y + "%";
        shuttle.style.transform = `translate(-50%, -50%) rotate(${rot}deg)`;
        paddle.style.left = px + "%";
        raf = requestAnimationFrame(frame);
      }
      raf = requestAnimationFrame(frame);

      function judgeMe() {
        const off = (sh.x - px) / (PADDLE_W / 2);
        if (Math.abs(off) <= HIT_TOL) return myShoot(clamp(off, -1, 1));
        // 取れなかった：そのまま下に落ちる
        loser = "me";
        launch(sh.x, sh.y, sh.x, 112, 300);
        state = "falling";
      }

      function judgeOpp() {
        if (Math.abs(sh.x - ox) <= OPP_REACH) return oppShoot();
        loser = "opp";
        launch(sh.x, sh.y, sh.x + (sh.x - ox > 0 ? 6 : -6), -12, 300);
        state = "falling";
      }

      // ---------- 得点 ----------
      let loser = null;
      function endPoint() {
        state = "point";
        shot = null;
        rally = 0;
        if (loser === "opp") {
          my++;
          api.sound.play("clear");
          showPop("あなたの得点！");
          addInk();
          say("conceded", 1300);
          setPose("conceded", INK_SHOW + closeupTime(INK[my - 1]));
          later(closeup, INK_SHOW);
        } else {
          them++;
          api.sound.play("miss");
          api.vibrate(60);
          showPop("早坂の得点…");
          splatter();
          setPose("scored", 1300);
          say("scored", 1200);
        }
        drawScore();

        // 墨ぬりのアップが終わるまで待つ
        const wait = loser === "opp" ? INK_SHOW + closeupTime(INK[my - 1]) + 300 : 1500;
        if (my >= WIN_POINTS || them >= WIN_POINTS) return later(finish, wait);
        // こちらがあと1点で勝てる状態になったら、早坂が本気を宣言してからサーブ
        if (loser === "opp" && my === WIN_POINTS - 1) {
          return later(() => {
            say("matchpoint", 1800);
            later(oppServe, 2000);
          }, wait);
        }
        // 点を取られた側がサーブ
        later(() => (loser === "me" ? waitMyServe() : oppServe()), wait);
      }

      function oppServe() {
        state = "idle";
        msg.textContent = "";
        say("serve", 900);
        later(oppShoot, 900);
      }

      function waitMyServe() {
        state = "serveWait";
        msg.textContent = "タップでサーブ！";
      }

      function finish() {
        state = "over";
        msg.textContent = "";
        const playerWon = my >= WIN_POINTS;
        say(playerWon ? "lose" : "win", 1800);
        showBig(playerWon);
      }

      // 最後のポーズを画面いっぱいに出す。結果画面はこの裏で開いておき、
      // タップか数秒で早坂が消えると見えるようにする
      let big = null;
      function showBig(playerWon) {
        const name = POSES[playerWon ? "lose" : "win"];
        const f = FACES[name];
        big = document.createElement("div");
        big.className = "dr-bigwin hn-big" + (playerWon ? "" : " gloat");
        big.innerHTML = `
          <div class="dr-bigwin-text">${playerWon ? "まいった～！" : "俺の勝ち～！"}</div>
          <div class="hn-big-body">
            <img src="${HERO_DIR}${name}_big.webp" alt="早坂" draggable="false">
            ${f ? `<div class="hn-face-ink" style="left:${f.x - f.w / 2}%;top:${f.y - f.h / 2}%;width:${f.w}%;height:${f.h}%">${INK.slice(0, my).map((m) => inkSvg(m)).join("")}</div>` : ""}
          </div>`;
        document.body.appendChild(big);
        if (playerWon) api.clear(`${my} - ${them} で早坂に勝利！墨 ${my} 個ぬってやった！`);
        else api.fail(`${my} - ${them} で早坂の勝ち…次は墨をぬってやれ！`);
        const close = () => {
          if (!big) return;
          const el = big;
          big = null;
          el.classList.add("out");
          setTimeout(() => el.remove(), 400);
        };
        big.addEventListener("pointerdown", close);
        later(close, 3200);
      }

      // ---------- 入力 ----------
      function movePaddle(e) {
        const r = court.getBoundingClientRect();
        px = clamp(((e.clientX - r.left) / r.width) * 100, PADDLE_W / 2, 100 - PADDLE_W / 2);
      }
      court.addEventListener("pointerdown", (e) => {
        movePaddle(e);
        if (state === "serveWait") {
          msg.textContent = "";
          // 反対側の奥を狙ってサーブ
          myShoot(px < 50 ? 0.35 : -0.35);
        }
      });
      court.addEventListener("pointermove", movePaddle);

      // 試合開始：最初のサーブだけプレイヤーから（ルールを読む時間をつくるため、タップするまで待つ）
      state = "serveWait";
      msg.textContent = "勝負だ！";
      later(() => say("start", 1000), 300);
      later(() => {
        if (state === "serveWait") msg.textContent = "タップでサーブ！";
      }, 1500);

      return () => {
        cancelAnimationFrame(raf);
        timers.forEach(clearTimeout);
        clearTimeout(say.t);
        clearTimeout(poseTimer);
        if (big) big.remove();
      };
    },
  });
})();
