// 福笑い：のっぺらぼうの早坂に、早坂のパーツを置く。有吉弘行のパーツ（ダミー）が混ざっている
(() => {
  const DATA = window.FUKU_DATA; // fukuwarai-data.js（make_parts.py が生成）
  const IMG_DIR = "images/fuku/";
  const PASS = 70; // 合格点
  const NEED = 6; // 顔に置くパーツの数

  // 盤面：上が正方形の顔、下がパーツ置き場（盤面の縦横比 1 : AREA_RATIO）
  const AREA_RATIO = 1.45;
  const FACE_H = 100 / AREA_RATIO; // 盤面の高さに対する顔の割合（%）
  const TRAY_SCALE = 0.65; // 置き場にあるときはパーツを小さく表示
  const COLS = [12.5, 37.5, 62.5, 87.5];
  const ROWS = [1, 3, 5].map((k) => FACE_H + ((100 - FACE_H) * k) / 6);

  // 画像を先に読み込んでおく
  ["noppera.jpg", "face.jpg", ...DATA.parts.map((p) => p.id + ".png")].forEach((f) => {
    new Image().src = IMG_DIR + f;
  });

  NENGA.register({
    id: "fuku",
    name: "福笑い",
    icon: "😆",
    bgm: "fuku",
    short: "のっぺらぼうに顔を戻そう",
    help: `早坂の顔を完成させろ！！！\nダミーもあるから気をつけろ！！\n\nクリアボーダー : ${PASS} 点`,

    mount(root, api) {
      const { clamp } = NENGA;
      root.innerHTML = `
        <p class="fw-msg" data-el="msg">顔の上：0 / ${NEED}</p>
        <div class="fw-area" data-el="area" style="aspect-ratio: 100 / ${AREA_RATIO * 100}">
          <img class="fw-face" data-el="face" src="${IMG_DIR}noppera.jpg" alt="のっぺらぼう" draggable="false">
          <img class="fw-face fw-real" src="${IMG_DIR}face.jpg" alt="" draggable="false">
          <div class="fw-badge" data-el="badge"></div>
          <div class="fw-tray" style="top:${FACE_H}%"></div>
        </div>
        <div class="controls" data-el="ctrl">
          <button class="btn primary" data-el="done" disabled>できた！</button>
        </div>`;
      const q = (n) => root.querySelector(`[data-el="${n}"]`);
      const area = q("area");
      const msg = q("msg");
      const doneBtn = q("done");

      // スクロールしなくても盤面とボタンが収まる幅にする（ボタンの段 76px と下の余白を引く）
      function fit() {
        const avail = NENGA.spaceBelow(area) - 76 - 24;
        area.style.maxWidth = Math.max(150, Math.min(420, avail / AREA_RATIO)) + "px";
      }
      fit();
      window.addEventListener("resize", fit);
      let phase = "play";
      let z = 10;

      // 12個のパーツを置き場にばらばらに並べる
      const slots = [];
      ROWS.forEach((y) => COLS.forEach((x) => slots.push([x, y])));
      slots.sort(() => Math.random() - 0.5);

      const parts = DATA.parts.map((p, i) => {
        const el = document.createElement("div");
        el.className = "fw-part";
        el.style.width = p.w + "%";
        el.innerHTML = `<img src="${IMG_DIR}${p.id}.png" alt="" draggable="false">`;
        area.appendChild(el);
        const part = { ...p, el, x: 0, y: 0, dragging: false, dx: 0, dy: 0 };
        setPos(part, slots[i][0], slots[i][1]);
        return part;
      });

      function onFace(p) {
        return p.y < FACE_H;
      }

      function setPos(p, x, y) {
        p.x = x;
        p.y = y;
        p.el.style.left = x + "%";
        p.el.style.top = y + "%";
        p.el.classList.toggle("in-tray", !onFace(p));
      }

      function refresh() {
        const n = parts.filter(onFace).length;
        doneBtn.disabled = n !== NEED;
        msg.textContent = n > NEED ? `顔の上：${n} / ${NEED}（多すぎ！）` : `顔の上：${n} / ${NEED}`;
      }

      parts.forEach((p) => {
        p.el.addEventListener("pointerdown", (e) => {
          if (phase !== "play") return;
          e.preventDefault();
          p.el.setPointerCapture(e.pointerId);
          const r = area.getBoundingClientRect();
          p.dx = e.clientX - (r.left + (p.x / 100) * r.width);
          p.dy = e.clientY - (r.top + (p.y / 100) * r.height);
          p.dragging = true;
          p.el.classList.add("dragging");
          p.el.style.zIndex = ++z;
          api.sound.play("tap");
        });
        p.el.addEventListener("pointermove", (e) => {
          if (!p.dragging) return;
          const r = area.getBoundingClientRect();
          setPos(
            p,
            clamp(((e.clientX - p.dx - r.left) / r.width) * 100, 0, 100),
            clamp(((e.clientY - p.dy - r.top) / r.height) * 100, 0, 100)
          );
        });
        const end = () => {
          if (!p.dragging) return;
          p.dragging = false;
          p.el.classList.remove("dragging");
          refresh();
        };
        p.el.addEventListener("pointerup", end);
        p.el.addEventListener("pointercancel", end);
      });

      doneBtn.addEventListener("click", judge);

      // 合格したら、自分の作品 → 本物 → 自分の作品 とゆっくり見比べてからクリア画面を出す
      const timers = [];
      const later = (fn, ms) => timers.push(setTimeout(fn, ms));
      function compare(resultText) {
        q("ctrl").innerHTML = "";
        const badge = q("badge");
        const show = (real, label) => {
          area.classList.toggle("compare", real);
          badge.textContent = label;
          badge.classList.remove("show");
          void badge.offsetWidth;
          badge.classList.add("show");
        };
        later(() => show(false, "あなたの作品"), 600);
        later(() => show(true, "本物"), 2600);
        later(() => show(false, "あなたの作品"), 5200);
        later(() => api.clear(resultText), 7200);
      }

      // 正解位置との距離（顔画像の一辺に対する %）
      const target = (p) => p.t;
      const dist = (p, t) => Math.hypot(p.x - t[0], (p.y / FACE_H) * 100 - t[1]);

      function score(placed) {
        const byKey = Object.fromEntries(placed.map((p) => [p.k, p]));
        // 俺のパーツだけを6個置いていれば、6種類が1個ずつそろう
        const keys = ["browL", "browR", "eyeL", "eyeR", "nose", "mouth"];
        if (keys.some((k) => !byKey[k])) return 0;
        let total = 0;
        // 左右のまゆ・目は入れ替わっていても OK
        for (const [a, b] of [["browL", "browR"], ["eyeL", "eyeR"]]) {
          const pa = byKey[a], pb = byKey[b];
          total += Math.min(
            dist(pa, target(pa)) + dist(pb, target(pb)),
            dist(pa, target(pb)) + dist(pb, target(pa))
          );
        }
        total += dist(byKey.nose, target(byKey.nose));
        total += dist(byKey.mouth, target(byKey.mouth));
        return Math.round(clamp(100 - (total / NEED) * 4, 0, 100));
      }

      function judge() {
        phase = "result";
        const placed = parts.filter(onFace);
        const wrong = placed.filter((p) => p.who !== "me").length;
        const s = wrong ? 0 : score(placed);
        const pass = s >= PASS;

        // 置き場に残ったパーツは片付ける
        parts.filter((p) => !onFace(p)).forEach((p) => (p.el.style.opacity = "0"));

        let comment;
        if (wrong) comment = `有吉弘行のパーツが ${wrong} 個混ざっているぞ！`;
        else if (s >= 90) comment = "本人よりイケメンかも！";
        else if (pass) comment = "ちゃんと俺の顔になった！";
        else if (s >= 40) comment = "惜しい！ちょっとずれてる";
        else comment = "誰これ！？";

        msg.innerHTML = `福度 <b>${s}</b> 点　${comment}`;
        if (pass) NENGA.cracker(); // 合格した瞬間にクラッカー
        else api.sound.play("miss");

        if (pass) return compare(`福度 ${s} 点　${comment}`);

        q("ctrl").innerHTML = `
          <button class="btn ghost" data-el="peek">本物と比べる</button>
          <button class="btn primary" data-el="again">もう一回</button>`;
        msg.innerHTML += `<br><small>${PASS}点以上で合格だよ</small>`;
        q("again").addEventListener("click", api.restart);

        // 押している間だけ本物の顔を見せる
        const peek = q("peek");
        const face = q("face");
        const on = (e) => {
          e.preventDefault();
          face.src = IMG_DIR + "face.jpg";
          parts.forEach((p) => p.el.classList.add("hide"));
        };
        const off = () => {
          face.src = IMG_DIR + "noppera.jpg";
          parts.forEach((p) => p.el.classList.remove("hide"));
        };
        peek.addEventListener("pointerdown", on);
        ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => peek.addEventListener(ev, off));
        peek.addEventListener("contextmenu", (e) => e.preventDefault());
      }

      return () => {
        window.removeEventListener("resize", fit);
        timers.forEach(clearTimeout);
      };
    },
  });
})();
