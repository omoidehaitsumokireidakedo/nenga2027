// 早坂おみくじ：年賀状を開いたあとに何回でも引ける
(() => {
  const { sound } = NENGA;
  const HERO = "images/hero/";

  // 運勢の中身（文面はここを書き換える）。weight は出やすさ
  const FORTUNES = [
    {
      name: "大吉", weight: 30, photo: "clear",
      items: [["願望", "叶う。早坂も応援してる"], ["恋愛", "追い風。今年は攻めろ"], ["金運", "お年玉がザクザク"], ["健康", "ばんそうこう要らず"]],
      word: "最高の一年になるぞ！",
    },
    {
      name: "中吉", weight: 25, photo: "hane_win",
      items: [["願望", "努力すれば叶う"], ["恋愛", "焦らずじっくり"], ["金運", "まずまず。使いすぎ注意"], ["健康", "よく寝ればよし"]],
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
      items: [["願望", "今は準備のとき"], ["恋愛", "一回休み"], ["金運", "財布のひもを締めよ"], ["健康", "羽根つきで墨に注意"]],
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

  function showResult(i, fresh) {
    const f = FORTUNES[i];
    stage.innerHTML = `
      <div class="omk-paper${fresh ? " fresh" : ""}">
        <p class="omk-title">早坂おみくじ</p>
        <p class="omk-result omk-${i === 0 ? "great" : i === FORTUNES.length - 1 ? "bad" : "mid"}">${f.name}</p>
        <img class="omk-photo" src="${HERO}${f.photo}.png" alt="">
        <dl class="omk-items">
          ${f.items.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}
        </dl>
        <p class="omk-word">早坂より：「${f.word}」</p>
        <div class="controls">
          <button class="btn primary" id="omikujiAgain">もう一回引く</button>
          <button class="btn ghost" id="omikujiClose">とじる</button>
        </div>
      </div>`;
    $("omikujiClose").addEventListener("click", close);
    $("omikujiAgain").addEventListener("click", open);
    if (fresh) {
      if (i === 0) NENGA.cracker();
      else sound.play(i === FORTUNES.length - 1 ? "miss" : "clear");
    }
  }

  function open() {
    sound.unlock();
    overlay.classList.add("show");

    // 箱を振る → 棒が出る → 結果
    stage.innerHTML = `
      <div class="omk-box-wrap">
        <div class="omk-box"><span>御神籤</span><i class="omk-stick"></i></div>
        <p class="omk-hint">箱を振っています…</p>
      </div>`;
    for (let t = 0; t < 1200; t += 200) setTimeout(() => sound.play("tap"), t);
    NENGA.vibrate([30, 60, 30, 60, 30]);
    const i = draw();
    setTimeout(() => stage.querySelector(".omk-box")?.classList.add("out"), 1300);
    setTimeout(() => showResult(i, true), 2100);
  }

  function close() {
    overlay.classList.remove("show");
  }

  btn.addEventListener("click", open);
})();
