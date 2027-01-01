// 早坂おみくじ：年賀状を開いたあとに何回でも引ける
(() => {
  const { sound, storage } = NENGA;
  const HERO = "images/hero/";

  // 大大吉の抽選は Apps Script（スプレッドシート）で行う。空なら抽選せず普通のおみくじだけ
  const GAS_URL = "https://script.google.com/macros/s/AKfycbzuwzs9ulumrhE1Uv4LVMSOAbTbY-RBh-JCHA1RlRxIaCazjyaw4WMeKZw2aBQozn8LCw/exec";
  const PRIZE_KEY = "nenga2027-prize"; // 当たったコードを端末に残しておく

  // 運勢の中身（文面はここを書き換える）。weight は出やすさ
  const FORTUNES = [
    {
      name: "大吉", weight: 30, photo: "clear",
      items: [["願望", "叶う。早坂も応援してる"], ["恋愛", "追い風。今年は攻めろ"], ["金運", "ありすぎて困る"], ["健康", "寝たら全部治る"]],
      word: "最高の一年になるぞ！",
    },
    {
      name: "中吉", weight: 25, photo: "hane_win",
      items: [["願望", "努力すれば叶う"], ["恋愛", "焦らずじっくり"], ["金運", "まずまず。使いすぎ注意"], ["健康", "3 食しっかり食べるとよし"]],
      word: "俺に勝てたなら大丈夫！",
    },
    {
      name: "小吉", weight: 15, photo: "help3",
      items: [["願望", "小さく叶う"], ["恋愛", "身近なところに縁あり"], ["金運", "貯金が吉"], ["健康", "寒さに気をつけて"]],
      word: "コツコツいこうぜ",
    },
    {
      name: "吉", weight: 15, photo: "help2",
      items: [["願望", "待てば来る"], ["恋愛", "笑顔が鍵"], ["金運", "落とし物に注意"], ["健康", "運動するとなおよし"]],
      word: "手を挙げて前に進め！",
    },
    {
      name: "末吉", weight: 10, photo: "help1",
      items: [["願望", "後半に叶う"], ["恋愛", "夏ごろに動きあり"], ["金運", "年末に向けて上向き"], ["健康", "高いところに注意"]],
      word: "ここから伸びるやつ！",
    },
    {
      name: "凶", weight: 5, photo: "fail",
      items: [["願望", "今は準備のとき"], ["恋愛", "一回休み"], ["金運", "財布のひもを締めよ"], ["健康", "野菜も食べよう"]],
      word: "あとは上がるだけ！ドンマイ！",
    },
  ];

  function draw() {
    const total = FORTUNES.reduce((a, f) => a + f.weight, 0);
    let r = Math.random() * total;
    for (let i = 0; i < FORTUNES.length; i++) {
      r -= FORTUNES[i].weight;
      if (r < 0) return i;
    }
    return 0;
  }

  const $ = (id) => document.getElementById(id);
  const overlay = $("omikujiOverlay");
  const stage = $("omikujiStage");
  const btn = $("omikujiBtn");
  const prizeBox = $("prizeBox");

  // 端末ID：ブラウザごとにランダムな番号を作って保存しておく（同じ人が何回当てたか見るため）
  const DEVICE_KEY = "nenga2027-device";
  function deviceId() {
    let id = storage.get(DEVICE_KEY, "");
    if (!id) {
      id = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("");
      storage.set(DEVICE_KEY, id);
    }
    return id;
  }

  // ユーザーエージェントから「iPhone / iOS 18.2 / Safari」のような読みやすい名前を作る
  function deviceName() {
    const ua = navigator.userAgent;
    let dev = "不明", os = "";
    let m;
    if (/iPhone/.test(ua)) dev = "iPhone";
    else if (/iPad|Macintosh/.test(ua) && navigator.maxTouchPoints > 1) dev = "iPad";
    else if ((m = /Android [\d.]+; ([^;)]+?)(?: Build|\))/.exec(ua))) dev = m[1].trim();
    if (dev === "K") dev = "Android"; // 最近の Android の Chrome は機種名を隠して "K" と送る
    else if (/Windows/.test(ua)) dev = "Windows";
    else if (/Macintosh/.test(ua)) dev = "Mac";
    if ((m = /OS (\d+)_(\d+)/.exec(ua)) && dev !== "Mac") os = `iOS ${m[1]}.${m[2]}`;
    else if ((m = /Android ([\d.]+)/.exec(ua))) os = `Android ${m[1]}`;
    const browser =
      /Line\//.test(ua) ? "LINE" :
      /Instagram/.test(ua) ? "Instagram" :
      /CriOS|Chrome\//.test(ua) && !/Edg/.test(ua) ? "Chrome" :
      /FxiOS|Firefox/.test(ua) ? "Firefox" :
      /Edg/.test(ua) ? "Edge" :
      /Safari/.test(ua) ? "Safari" : "その他";
    return [dev, os, browser].filter(Boolean).join(" / ");
  }

  function deviceParams() {
    const q = new URLSearchParams({
      did: deviceId(),
      dev: deviceName(),
      scr: `${screen.width}x${screen.height}`,
      lang: navigator.language || "",
      ua: navigator.userAgent.slice(0, 300),
    });
    return q.toString();
  }

  // 残り本数：年賀状の画面を開いたときに聞きにいく。引いたときは抽選の返事に入っている
  const prizeLeft = $("prizeLeft");
  function showLeft(left) {
    const n = (v) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : null);
    const sup = n(left.super), grand = n(left.grand);
    if (sup === null || grand === null) return;
    prizeLeft.innerHTML = `<span class="super">超大吉 残り <b>${sup}</b> 本</span><span>大大吉 残り <b>${grand}</b> 本</span>`;
    prizeLeft.hidden = false;
  }
  // ついでに、この端末が当てた当たりもサーバーから受け取り直す
  // （当たったのに電波が悪くて返事が届かず、画面に出せなかったときの救済）
  async function fetchLeft() {
    if (!GAS_URL) return;
    try {
      const res = await fetch(`${GAS_URL}?action=stats&did=${encodeURIComponent(deviceId())}&t=${Date.now()}`);
      const data = await res.json();
      if (data && data.left) showLeft(data.left);
      if (data && Array.isArray(data.mine)) {
        let added = false;
        for (const m of data.mine) {
          if (!m || typeof m.code !== "string") continue;
          if (addPrize(m.code, m.rank === "super" ? "super" : "grand")) added = true;
        }
        if (added) renderPrizeBox();
      }
    } catch {
      // 取れなければ何も出さない
    }
  }

  // Apps Script に「引いた」と伝えて、大大吉なら { hit: true, code } が返る。
  // 失敗や時間切れ（15秒）のときは はずれ 扱いにする。返事が来るまで箱は振り続ける
  async function askServer() {
    if (!GAS_URL) return { hit: false };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const res = await fetch(`${GAS_URL}?action=draw&t=${Date.now()}&${deviceParams()}`, { signal: ctrl.signal });
      const data = await res.json();
      if (data && data.left) showLeft(data.left);
      if (!data || !data.hit || typeof data.code !== "string") return { hit: false };
      return {
        hit: true,
        code: data.code,
        rank: data.rank === "super" ? "super" : "grand",
        pattern: data.pattern === "revive" ? "revive" : "hit", // 演出は Apps Script が決めてシートに記録する
        // 昇格演出：超大吉なら必ず成功。大大吉でも "fail" なら「まだだ」→ ぷしゅ～ を見せる
        promo: data.rank === "super" ? "super" : data.promo === "fail" ? "fail" : "",
      };
    } catch {
      return { hit: false };
    } finally {
      clearTimeout(timer);
    }
  }

  // 当たったコードの一覧 [{ code, rank }]。前の形式（文字列だけ）は大大吉として読む
  function savedCodes() {
    return storage.get(PRIZE_KEY, []).map((c) => (typeof c === "string" ? { code: c, rank: "grand" } : c));
  }
  // 当たりを端末に保存する。保存したら true（同じ当たりは二重に保存しない。等級も見る）
  function addPrize(code, rank) {
    const codes = savedCodes();
    if (codes.some((c) => c.code === code && c.rank === rank)) return false;
    storage.set(PRIZE_KEY, [...codes, { code, rank }]);
    return true;
  }
  const RANK_LABEL = { super: "超大吉（5000円）", grand: "大大吉（777円）" };

  // 年賀状の画面に、これまで当たったコードを出す
  function renderPrizeBox() {
    const codes = savedCodes();
    prizeBox.hidden = codes.length === 0;
    prizeBox.innerHTML = "";
    if (!codes.length) return;
    const h = document.createElement("p");
    h.className = "prize-head";
    h.textContent = "🎁 当たったお年玉";
    prizeBox.append(h);
    codes.forEach((c) => {
      const label = document.createElement("p");
      label.className = "prize-label" + (c.rank === "super" ? " super" : "");
      label.textContent = RANK_LABEL[c.rank] || RANK_LABEL.grand;
      prizeBox.append(label, codeRow(c.code));
    });
  }

  // ギフトの受け取り URL か。https で始まるものだけリンクにする（javascript: などは通さない）
  function giftUrl(code) {
    try {
      const u = new URL(code);
      return u.protocol === "https:" ? u.href : null;
    } catch {
      return null;
    }
  }

  // 当たりの中身（文字はサーバーから来るので textContent / href で入れる）
  // URL なら「受け取る」ボタンで開き、URL のコピーもできる。URL でなければ今までどおりコード＋コピー
  function codeRow(code) {
    const url = giftUrl(code);
    const row = document.createElement("div");
    row.className = "prize-row" + (url ? " url" : "");
    const c = document.createElement("code");
    c.textContent = code;
    const b = document.createElement("button");
    b.className = "btn prize-copy";
    b.textContent = url ? "URL をコピー" : "コピー";
    b.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(code);
        b.textContent = "コピーした！";
      } catch {
        // コピーできない端末では、長押しで選べるように文字を選択しておく
        const r = document.createRange();
        r.selectNodeContents(c);
        getSelection().removeAllRanges();
        getSelection().addRange(r);
      }
    });
    if (url) {
      const a = document.createElement("a");
      a.className = "btn primary prize-open";
      a.href = url;
      a.target = "_blank"; // おみくじの画面は残したまま、別のタブで開く
      a.rel = "noopener noreferrer";
      a.textContent = "🎁 お年玉を受け取る";
      row.append(a, c, b);
    } else {
      row.append(c, b);
    }
    return row;
  }

  // 大大吉の前のパチンコ風演出。終わったら resolve する
  const CUTINS = [
    { at: 700, img: `${HERO}help1.png`, word: "チャンス！", cls: "pk-red from-right", se: ["kyuin", "jan"], voice: "chance" },
    { at: 2100, img: `${HERO}hane_win_big.webp`, word: "激アツ!!", cls: "pk-gold from-left", se: ["kyuin", "gekiatsu"], voice: "gekiatsu" },
  ];

  // 早坂さんの声（sounds/omikuji/名前.m4a）
  const VOICE = "sounds/omikuji/";
  const VOICES = ["q", "chance", "gekiatsu", "kakutei", "grand", "otoshidama", "are", "uso", "donmai", "matei",
    "mada", "chou5000", "super_code", "yossha", "mama", "ageru"];
  // 演出中は声と声の間で BGM が戻らないように、演出の終わりまで小さくしておく
  let quietUntil = 0;
  function say(name) {
    sound.voice(`${VOICE}${name}.m4a`);
    const rest = (quietUntil - Date.now()) / 1000;
    if (rest > 0) sound.duck(rest);
  }
  const BAD = FORTUNES.length - 1; // 凶

  // におわせ（ガセ予告）：普通の運勢でもときどき途中まで演出を出す。
  // 「早坂確定」は大大吉のときだけ。戻り値 0 = なし, 1 = チャンスまで, 2 = 激アツまで
  function fakeLevel(i) {
    if (Math.random() >= (i === 0 ? 0.25 : 0.1)) return 0;
    return Math.random() < 0.25 ? 2 : 1;
  }

  // 心臓の音（早坂さんの録音）。BEATS は音の中の「どっ」「くん」の位置（秒）
  const HEART = "sounds/omikuji/heartbeat.m4a";
  const HEART_LEN = 3900;
  const BEATS = [0.08, 0.4, 1.64, 1.98, 3.18, 3.5];

  // mode:
  //   "hit"    … チャンス → 激アツ → どっくん → 早坂確定 → 大大吉
  //   "revive" … 激アツ → どっくん → ぷしゅ～ → 凶 → ぷちゅん → 早坂確定 → 大大吉（復活演出）
  //   "fake"   … upto = 1: チャンスで しゅ～～ん / upto = 2: 激アツ → どっくん → ぷしゅ～（普通の結果へ）
  function pachinko(mode, upto = 2, promo = "") {
    return new Promise((done) => {
      const pk = document.createElement("div");
      pk.className = "pk";
      pk.innerHTML = `<p class="pk-q">！？</p>`;
      overlay.append(pk);
      const later = (ms, fn) => setTimeout(fn, ms);
      const finish = (ms) => later(ms, () => {
        pk.remove();
        quietUntil = Date.now() + 3000; // 結果の紙の声のあいだだけ小さくしておく
        sound.duck(3);
        done();
      });
      const cuts = mode === "fake" ? CUTINS.slice(0, upto) : CUTINS;
      const stopAt = cuts[cuts.length - 1].at + 1300; // 最後のカットインを止めるタイミング（声を言い終わってから）

      quietUntil = Date.now() + 25000; // 終わったら finish で戻す
      sound.duck(25);
      sound.play("dodon");
      say("q");
      NENGA.vibrate([80, 60, 80]);

      cuts.forEach((c) => {
        later(c.at, () => {
          pk.querySelector(".pk-q")?.remove();
          cutIn(pk, c); // 最後のカットインは止めて残す（どっくん・しぼむ演出に使う）
        });
      });

      // チャンス止まり：しゅ～～んとしぼむ
      if (mode === "fake" && upto === 1) {
        later(stopAt, () => {
          pk.classList.add("pk-gase");
          sound.play("shuun");
          say("are");
        });
        finish(stopAt + 1300);
        return;
      }

      // どっくん：激アツのカットインが止まって暗くなり、心臓の音に合わせて画面が脈打つ
      later(stopAt, () => heartbeat(pk, later));
      let t = stopAt + HEART_LEN;

      if (mode === "hit") {
        later(t, () => {
          pk.className = "pk";
          pk.innerHTML = "";
          kakutei(pk);
        });
        later(t + KAKUTEI_LEN, () => grand(pk));
        ending(pk, t + KAKUTEI_LEN, promo, later, finish);
        return;
      }

      // ぷしゅ～：色が抜けてしぼむ
      later(t, () => {
        pk.classList.remove("thump");
        pk.classList.add("pk-gase");
        sound.play("pushuu");
        say("uso");
      });
      if (mode === "fake") {
        finish(t + 1600);
        return;
      }

      // 復活：凶を一瞬見せる（ボタンは押せない）→ ぷちゅん → 早坂確定
      t += 1600;
      later(t, () => {
        pk.className = "pk pk-see";
        pk.innerHTML = `<div class="pk-fakepaper">${paperHtml(BAD, true)}</div>`;
        sound.play("miss");
        say("donmai");
      });
      later(t + 1500, () => {
        pk.classList.add("pk-off");
        sound.play("puchun");
        NENGA.vibrate(30);
      });
      // 真っ暗の中で「まてぃー！」
      later(t + 2300, () => say("matei"));
      later(t + 4000, () => {
        pk.className = "pk";
        pk.innerHTML = "";
        kakutei(pk);
      });
      later(t + 4000 + KAKUTEI_LEN, () => grand(pk));
      ending(pk, t + 4000 + KAKUTEI_LEN, promo, later, finish);
    });
  }

  // どっくん：pk に pk-heart を付け、心臓の音に合わせて thump を付け直す
  function heartbeat(pk, later) {
    pk.classList.add("pk-heart");
    sound.voice(HEART);
    sound.duck((quietUntil - Date.now()) / 1000);
    for (const b of BEATS) {
      later(b * 1000, () => {
        pk.classList.remove("thump");
        void pk.offsetWidth; // アニメーションをやり直すため
        pk.classList.add("thump");
        NENGA.vibrate(50);
      });
    }
  }

  // 斜めの帯のカットイン
  function cutIn(pk, c) {
    const el = document.createElement("div");
    el.className = `pk-cut ${c.cls}`;
    el.innerHTML = `<div class="pk-band"></div><div class="pk-pic" style="--mask:url('${c.img}')"><img src="${c.img}" alt=""></div><p class="pk-word">${c.word}</p>`;
    pk.append(el);
    stars(el, 3, 0.3);
    c.se.forEach((n) => sound.play(n));
    if (c.voice) say(c.voice);
    setTimeout(() => sound.play("kira"), 350);
    NENGA.vibrate([60, 40, 60]);
    return el;
  }

  // キラッ：まわりに星
  function stars(el, count, delay) {
    for (let k = 0; k < count; k++) {
      const st = document.createElement("i");
      st.className = "pk-star";
      st.textContent = "✦";
      st.style.left = 10 + Math.random() * 75 + "%";
      st.style.top = 15 + Math.random() * 60 + "%";
      st.style.animationDelay = delay + k * 0.15 + "s";
      el.append(st);
    }
  }

  const KAKUTEI_LEN = 2900; // 早坂確定の画面の長さ（「早坂！確定！」を言い終わるまで）
  const GRAND_LEN = 3900; // 大大吉の画面の長さ（「大大吉！おめでとう！」を言い終わるまで）

  // 早坂確定：手配書が叩きつけられて「確定」のハンコがドン
  function kakutei(pk) {
    pk.querySelector(".pk-q")?.remove();
    const el = document.createElement("div");
    el.className = "pk-cut pk-kakutei";
    el.innerHTML = `
      <div class="pk-rays"></div>
      <div class="pk-poster"><img src="${HERO}kakutei.webp" alt=""><span class="pk-hanko">確定</span></div>
      <p class="pk-word">早坂確定!!!</p>`;
    pk.append(el);
    stars(el, 5, 0.5);
    sound.play("kakutei");
    say("kakutei");
    NENGA.vibrate([200, 50, 200]);
    setTimeout(() => { sound.play("dodon"); NENGA.vibrate(250); }, 650);
    setTimeout(() => el.remove(), KAKUTEI_LEN);
  }

  // 大大吉が出たあと：超大吉なら昇格演出を足す
  // 大大吉が出たあと：promo が "super" なら昇格成功（超大吉）、"fail" なら昇格失敗（ぷしゅ～で大大吉のまま）
  const PROMO_DECIDE = 2500 + HEART_LEN; // 「まだだ」→ どっくんが終わって、成功か失敗かが分かるまで
  function ending(pk, at, promo, later, finish) {
    if (!promo) return finish(at + GRAND_LEN);
    later(at + GRAND_LEN, () => promote(pk, later, promo === "super"));
    finish(at + GRAND_LEN + PROMO_DECIDE + (promo === "super" ? 4600 : 1800)); // 「超！大！吉ー！」/「うそやろ…」まで
  }

  // 昇格演出：ノイズ → 真っ暗で一拍 →「…まだだ！」で溜める → 金の「超」が突き刺さる / ぷしゅ～
  function promote(pk, later, success) {
    pk.classList.add("pk-glitch");
    sound.play("glitch");
    later(450, () => sound.play("glitch"));
    NENGA.vibrate([30, 30, 30, 30, 30, 30, 30]);
    // 真っ暗で無音（0.7秒）
    later(900, () => {
      pk.className = "pk pk-final pk-wait pk-dark";
      pk.innerHTML = "";
    });
    // 「…まだだ！」→ どっくん どっくん
    later(1600, () => {
      pk.className = "pk pk-final pk-wait";
      pk.innerHTML = `<p class="pk-mada">…まだだ！</p>`;
      sound.play("dodon");
      say("mada");
    });
    later(2500, () => heartbeat(pk, later));

    if (!success) {
      later(PROMO_DECIDE, () => {
        pk.classList.remove("pk-heart", "thump");
        pk.classList.add("pk-madafail");
        sound.play("pushuu");
        say("uso");
      });
      return;
    }

    later(PROMO_DECIDE, () => {
      pk.className = "pk pk-final pk-super";
      pk.innerHTML = `
        <div class="pk-flash"></div>
        <div class="pk-rays gold"></div>
        <img class="pk-hero" src="${HERO}clear_big.webp" alt="">
        <p class="pk-big"><span class="pk-chou">超</span>大吉</p>`;
      for (let k = 0; k < 40; k++) {
        const g = document.createElement("i");
        g.className = "pk-goldbit";
        g.style.left = Math.random() * 100 + "%";
        g.style.animationDelay = Math.random() * 1.5 + "s";
        g.style.animationDuration = 1.2 + Math.random() * 1.2 + "s";
        pk.append(g);
      }
      sound.play("zuga");
      say("chou5000");
      later(200, () => sound.play("superfanfare"));
      later(300, () => NENGA.cracker());
      later(1100, () => NENGA.cracker());
      NENGA.vibrate([400, 80, 400, 80, 400]);
    });
  }

  // 虹色の背景に「大大吉」がドーン
  function grand(pk) {
    pk.className = "pk pk-final";
    pk.innerHTML = `
      <div class="pk-flash"></div>
      <div class="pk-rays"></div>
      <img class="pk-hero" src="${HERO}clear_big.webp" alt="">
      <p class="pk-big">大大吉</p>`;
    sound.play("dodon");
    say("grand");
    setTimeout(() => sound.play("fanfare"), 150);
    setTimeout(() => NENGA.cracker(), 250);
    NENGA.vibrate([300, 80, 300]);
  }

  function showGrand(code, rank) {
    const sup = rank === "super";
    stage.innerHTML = `
      <div class="omk-paper fresh grand${sup ? " super" : ""}">
        <p class="omk-title">早坂おみくじ</p>
        <p class="omk-result omk-grand">${sup ? "超大吉" : "大大吉"}</p>
        <img class="omk-photo" src="${HERO}clear.png" alt="">
        <p class="grand-text">おめでとう！！<br>早坂からのお年玉<br><b>Amazon ギフトカード${sup ? " 5000円分" : " 777円分"}</b>が当たったよ</p>
        <div id="grandCode"></div>
        <p class="grand-note">${giftUrl(code) ? "受け取りリンク" : "コード"}は年賀状の画面にも残ります</p>
        <div class="controls">
          <button class="btn primary" id="omikujiAgain">もう一回引く</button>
          <button class="btn ghost" id="omikujiClose">とじる</button>
        </div>
      </div>`;
    $("grandCode").append(codeRow(code));
    $("omikujiClose").addEventListener("click", close);
    $("omikujiAgain").addEventListener("click", open);
    NENGA.cracker();
    setTimeout(() => sound.play(sup ? "superfanfare" : "fanfare"), 300);
    setTimeout(() => say(sup ? "super_code" : "otoshidama"), 600);
    setTimeout(() => NENGA.cracker(), 900);
  }

  // おみくじの紙の HTML。dummy = true なら押せないボタンにする（復活演出の偽の凶）
  function paperHtml(i, dummy = false, fresh = true) {
    const f = FORTUNES[i];
    return `
      <div class="omk-paper${fresh ? " fresh" : ""}">
        <p class="omk-title">早坂おみくじ</p>
        <p class="omk-result omk-${i === 0 ? "great" : i === FORTUNES.length - 1 ? "bad" : "mid"}">${f.name}</p>
        <img class="omk-photo" src="${HERO}${f.photo}.png" alt="">
        <dl class="omk-items">
          ${f.items.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}
        </dl>
        <p class="omk-word">早坂より：「${f.word}」</p>
        <div class="controls">
          <button class="btn primary" ${dummy ? "disabled" : 'id="omikujiAgain"'}>もう一回引く</button>
          <button class="btn ghost" ${dummy ? "disabled" : 'id="omikujiClose"'}>とじる</button>
        </div>
      </div>`;
  }

  function showResult(i, fresh) {
    stage.innerHTML = paperHtml(i, false, fresh);
    $("omikujiClose").addEventListener("click", close);
    $("omikujiAgain").addEventListener("click", open);
    if (fresh) {
      if (i === 0) NENGA.cracker();
      else sound.play(i === FORTUNES.length - 1 ? "miss" : "clear");
      // 大吉「よっしゃー！」 / 凶「あとは上がるだけや」 / それ以外「まあまあやな」
      setTimeout(() => say(i === 0 ? "yossha" : i === BAD ? "ageru" : "mama"), 300);
    }
  }

  function open() {
    sound.unlock();
    // 声と心臓の音を先に読み込む（2回目以降は何もしない）
    sound.loadVoices([HEART, ...VOICES.map((v) => `${VOICE}${v}.m4a`)]);
    overlay.classList.add("show");

    // 箱を振る → 棒が出る → 結果
    stage.innerHTML = `
      <div class="omk-box-wrap">
        <div class="omk-box"><i class="omk-stick"></i><div class="omk-body"><span>御神籤</span></div></div>
        <p class="omk-hint">箱を振っています…</p>
      </div>`;
    for (let t = 0; t < 1200; t += 200) setTimeout(() => sound.play("tap"), t);
    NENGA.vibrate([30, 60, 30, 60, 30]);
    const i = draw();
    const server = askServer();
    const minShake = new Promise((r) => setTimeout(r, 1300));
    // 最低1.3秒振って、サーバーの返事が来たら箱を逆さにする（返事が遅いときは振り続ける）→ 0.8秒後に結果
    Promise.all([server, minShake])
      .then(([res]) => {
        const box = stage.querySelector(".omk-box");
        if (box) box.classList.add("out");
        return new Promise((r) => setTimeout(() => r(res), 800));
      })
      .then((res) => {
      // 画面を閉じていても、当たりは先に保存しておく
      if (res.hit && addPrize(res.code, res.rank)) renderPrizeBox();
      if (!overlay.classList.contains("show")) return;
      if (res.hit) {
        stage.innerHTML = "";
        const isSuper = res.rank === "super";
        pachinko(res.pattern, 2, res.promo).then(() => showGrand(res.code, res.rank));
      } else {
        const lv = fakeLevel(i);
        if (lv) {
          stage.innerHTML = "";
          pachinko("fake", lv).then(() => showResult(i, true));
        } else {
          showResult(i, true);
        }
      }
    });
  }

  function close() {
    overlay.classList.remove("show");
  }

  btn.addEventListener("click", open);
  $("letterBtn").addEventListener("click", fetchLeft);
  renderPrizeBox();
})();
