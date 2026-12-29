// 共通部品：ゲームの登録、効果音、振動、保存
window.NENGA = (() => {
  const games = [];

  const storage = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem(key);
        return v === null ? fallback : JSON.parse(v);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {
        /* プライベートモードなどで保存できなくても遊べるようにする */
      }
    },
  };

  // 効果音（音声ファイルを使わず WebAudio で鳴らす）
  const sound = (() => {
    let ctx = null;
    let enabled = storage.get("nenga2027-sound", true);

    // iPhone はユーザー操作の中で一度 resume しないと音が出ない
    function unlock() {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) ctx = new AC();
      }
      if (ctx && ctx.state === "suspended") ctx.resume();
    }

    function tone(freq, dur, type = "sine", vol = 0.12, when = 0) {
      if (!enabled || !ctx) return;
      const t = ctx.currentTime + when;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + dur);
    }

    // 音の高さを滑らせる（パチンコの「キュイーン」）
    function sweep(f0, f1, dur, type = "square", vol = 0.06, when = 0) {
      if (!enabled || !ctx) return;
      const t = ctx.currentTime + when;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.setValueAtTime(vol, t + dur * 0.7);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + dur);
    }

    // 空気が抜ける「ぷしゅ～」：ノイズにかけるフィルターを高い音から低い音へ下げる
    function hiss(dur, vol, f0, f1, when = 0) {
      if (!enabled || !ctx) return;
      const t = ctx.currentTime + when;
      const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.Q.value = 1.2;
      f.frequency.setValueAtTime(f0, t);
      f.frequency.exponentialRampToValueAtTime(f1, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.03);
      g.gain.setValueAtTime(vol, t + dur * 0.3);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f).connect(g).connect(ctx.destination);
      src.start(t);
    }

    // クラッカーの「パン！」：ノイズを一瞬だけ鳴らす
    function noise(dur, vol, when = 0) {
      if (!enabled || !ctx) return;
      const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const f = ctx.createBiquadFilter();
      f.type = "highpass";
      f.frequency.value = 700;
      const g = ctx.createGain();
      g.gain.value = vol;
      src.connect(f).connect(g).connect(ctx.destination);
      src.start(ctx.currentTime + when);
    }


    // ---------- BGM：琴っぽい音と太鼓で曲をループ ----------
    const N = {
      Bb2: 116.5, C3: 130.8, D3: 146.8, E3: 164.8, F3: 174.6, G3: 196.0, A3: 220.0,
      C4: 261.6, D4: 293.7, E4: 329.6, F4: 349.2, G4: 392.0, A4: 440.0, Bb4: 466.2, B4: 493.9,
      C5: 523.3, D5: 587.3, E5: 659.3,
    };
    // N にない音名（F#5, E6 など）は計算で出す
    const SEMI = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
    function freq(name) {
      if (N[name]) return N[name];
      const m = /^([A-G])(#|b)?(\d)$/.exec(name);
      const semi = SEMI[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + (m[3] - 4) * 12;
      return (N[name] = 440 * Math.pow(2, semi / 12));
    }
    // melody: [音, 拍数]、bass: 1小節ごとの低音（1拍目と3拍目に鳴らす）
    const SONGS = {
      // 「お正月」（作詞 東くめ・作曲 滝廉太郎、1901年。著作権の保護期間は終了）
      // 旋律は Wikipedia「お正月 (歌曲)」の楽譜（ヘ長調・4/4）による
      lobby: {
        bpm: 112,
        melody: [
          ["F4", 2], ["G4", 1], ["F4", .5], ["G4", .5], ["A4", 1], ["C5", 1], ["A4", 2],
          ["G4", 1], ["G4", 1], ["F4", 1], ["G4", 1], ["A4", 3], [null, 1],
          ["F4", .5], ["F4", .5], ["D4", .5], ["D4", .5], ["C4", .5], ["C4", .5], ["C4", 1],
          ["F4", .5], ["F4", .5], ["G4", .5], ["G4", .5], ["A4", 2],
          ["A4", .5], ["A4", .5], ["G4", 1], ["F4", .5], ["F4", .5], ["F4", .5], ["F4", .5],
          ["G4", .5], ["G4", .5], ["A4", .5], ["A4", .5], ["C5", 2],
          ["F4", 2], ["G4", 1], ["F4", .5], ["G4", .5], ["A4", 1], ["C5", 1], ["A4", 1], ["A4", 1],
          ["G4", 1], ["G4", 1], ["A4", 1], ["G4", 1], ["F4", 3], [null, 1],
        ],
        bass: ["F3", "F3", "C3", "F3", "Bb2", "F3", "F3", "C3", "F3", "F3", "C3", "F3"],
      },
      // だるま落とし用：お正月を速く、太鼓を強めに（下で lobby をコピーして作る）
      daruma: null,
      // 福笑い用：ヨナ抜き音階のオリジナル曲
      fuku: {
        bpm: 100,
        melody: [
          ["A4", 1], ["B4", .5], ["A4", .5], ["G4", 1], ["E4", 1],
          ["D4", 1], ["E4", .5], ["G4", .5], ["A4", 2],
          ["B4", 1], ["D5", .5], ["B4", .5], ["A4", 1], ["G4", 1],
          ["E4", 1], ["G4", .5], ["E4", .5], ["D4", 2],
          ["D5", 1], ["B4", 1], ["A4", .5], ["B4", .5], ["D5", 1],
          ["E5", 1], ["D5", .5], ["B4", .5], ["A4", 2],
          ["G4", 1], ["A4", .5], ["B4", .5], ["A4", 1], ["G4", 1],
          ["E4", 1], ["D4", .5], ["E4", .5], ["D4", 2],
        ],
        bass: ["D3", "G3", "A3", "D3", "G3", "A3", "E3", "D3"],
      },
      // 凧あげ用：「ふじの山」（作詞 巌谷小波・作曲者不詳、1910年。著作権の保護期間は終了）
      // 旋律は Wikipedia「ふじの山」の楽譜（ハ長調・4/4）による
      tako: {
        bpm: 108,
        melody: [
          ["G4", 1.5], ["G4", .5], ["A4", 1], ["G4", 1],
          ["E4", 1], ["C4", .5], ["D4", .5], ["E4", 1], [null, 1],
          ["D4", 1.5], ["G4", .5], ["G4", 1], ["F4", .5], ["E4", .5],
          ["D4", 3], [null, 1],
          ["G4", 1.5], ["G4", .5], ["E4", 1], ["C4", 1],
          ["A4", 1.5], ["B4", .5], ["C5", 1], ["A4", 1],
          ["G4", 1.5], ["A4", .5], ["G4", .5], ["F4", .5], ["E4", .5], ["D4", .5],
          ["C4", 3], [null, 1],
          ["D4", 1.5], ["D4", .5], ["D4", 1], ["D4", 1],
          ["C4", .5], ["D4", .5], ["E4", .5], ["F4", .5], ["G4", 1], [null, 1],
          ["A4", 1.5], ["B4", .5], ["C5", 1], ["A4", 1],
          ["G4", 3], [null, 1],
          ["C5", 2], ["A4", 1], ["F4", 1],
          ["E4", 2], ["A4", 1], ["G4", 1],
          ["F4", 1], ["E4", 1], ["D4", 1.5], ["C4", .5],
          ["C4", 3], [null, 1],
        ],
        bass: ["C3", "C3", "G3", "G3", "C3", "F3", "G3", "C3", "G3", "C3", "F3", "G3", "F3", "C3", "G3", "C3"],
      },
      // 羽根つき用：「雪」（ゆきやこんこ。文部省唱歌、作詞・作曲者不詳、1911年。著作権の保護期間は終了）
      // 旋律は Wikipedia「雪 (童謡)」の楽譜（ヘ長調・2/4）による。
      // 16分音符を 0.5 拍で鳴らすため、8分音符を 1 拍として書いている（1 小節 = 2/4 の 1 小節）
      hane: {
        bpm: 200,
        melody: [
          ["C5", 1.5], ["D5", .5], ["C5", 1.5], ["D5", .5],
          ["C5", 2], ["A4", 1], [null, 1],
          ["A4", 1.5], ["Bb4", .5], ["A4", 1.5], ["Bb4", .5],
          ["A4", 2], ["F4", 1], [null, 1],
          ["A4", 2], ["F4", 1], ["G4", 1],
          ["A4", 2], ["F4", 1], ["G4", 1],
          ["A4", 1.5], ["Bb4", .5], ["C5", 1], ["C5", 1],
          ["G4", 1.5], ["A4", .5], ["G4", 1], [null, 1],
          ["C5", 1.5], ["D5", .5], ["C5", 1.5], ["D5", .5],
          ["C5", 1], ["C5", 1], ["A4", 1], ["A4", 1],
          ["A4", 1.5], ["Bb4", .5], ["A4", 1.5], ["Bb4", .5],
          ["A4", 1], ["A4", 1], ["F4", 1], [null, 1],
          ["D5", 2], ["C5", 1], ["A4", 1],
          ["C5", 1], ["C5", 1], ["A4", 1], ["F4", 1],
          ["A4", 1], ["A4", 1], ["G4", 1.5], ["G4", .5],
          ["F4", 2], [null, 2],
        ],
        bass: ["F3", "F3", "Bb2", "F3", "F3", "F3", "F3", "C3", "F3", "F3", "Bb2", "F3", "Bb2", "F3", "C3", "F3"],
      },
      // 年賀状画面用：「春の海」冒頭（作曲 宮城道雄、1929年。宮城は 1956年没で、日本での著作権の保護期間は終了）
      // 旋律は ミューテック「春の海」の MIDI（BGM 利用可）の主旋律による。
      // 細かい音（3連符など）があるので、拍の位置を直接書く：[開始拍, 音, 長さ]
      haru: {
        bpm: 70,
        drums: "none",
        loopBeats: 44,
        seq: [
          [0, "E3", 0.5], [0.5, "B3", 0.25], [0.75, "D4", 0.25], [1, "E4", 0.25], [1.25, "A4", 0.25], [1.5, "B4", 0.25],
          [1.75, "A4", 0.25], [2, "E4", 1.5], [4, "E3", 0.5], [4.5, "B3", 0.25], [4.75, "D4", 0.25], [5, "E4", 0.25],
          [5.25, "A4", 0.25], [5.5, "B4", 0.25], [5.75, "D5", 0.25], [6, "E5", 1.5], [8, "D5", 0.25], [8.1667, "E5", 1.75],
          [10, "G5", 0.75], [10.6667, "E5", 0.25], [10.8333, "D5", 0.25], [11, "B4", 0.5], [11.5, "A4", 0.5], [12, "E4", 3],
          [15, "D5", 0.25], [15.25, "E5", 0.25], [15.5, "G5", 0.25], [15.75, "A5", 0.25], [16, "B5", 1.75], [17.75, "A5", 0.25],
          [18, "B5", 3], [21, "E5", 0.5], [21.5, "D5", 0.25], [21.6667, "E5", 0.25], [21.8333, "D5", 0.25], [22, "B4", 1.75],
          [23.75, "A4", 0.25], [24, "B4", 2], [27, "E4", 0.5], [27.5, "E5", 0.5], [28, "E5", 3], [31, "G5", 0.5],
          [31.5, "E5", 0.25], [31.75, "D5", 0.25], [32, "E5", 3.5], [36, "F4", 4], [40, "E4", 4],
        ],
        bass: ["E3", "E3", "A3", "A3", "E3", "E3", "E3", "E3", "A3", "D3", "A3"],
      },
    };
    SONGS.daruma = { ...SONGS.lobby, bpm: 150, drums: "drive" };
    // 拍の位置 → 鳴らす音 の表を作っておく
    for (const song of Object.values(SONGS)) {
      if (song.seq) continue; // 拍の位置を直接書いた曲はそのまま使う
      song.notes = new Map();
      let pos = 0;
      for (const [note, len] of song.melody) {
        if (note) song.notes.set(pos, note);
        pos += len;
      }
      song.loopBeats = pos;
    }

    let bgmGain = null;
    let bgmTimer = null;
    let song = null;
    let loopStart = 0;
    let scheduledUntil = 0; // 何拍目まで予約したか（0.5 拍刻み）
    let wanted = null; // いま流したい曲の名前

    function koto(freq, t, vol, decay = 1.4) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      g.connect(bgmGain);
      [[1, "triangle", 1], [2, "sine", 0.35], [3, "sine", 0.12]].forEach(([mul, type, v]) => {
        const o = ctx.createOscillator();
        const og = ctx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(freq * mul * 1.004, t);
        o.frequency.exponentialRampToValueAtTime(freq * mul, t + 0.06); // はじいた瞬間の音程の揺れ
        og.gain.value = v;
        o.connect(og).connect(g);
        o.start(t);
        o.stop(t + decay + 0.1);
      });
    }

    function taiko(t, vol) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.setValueAtTime(120, t);
      o.frequency.exponentialRampToValueAtTime(45, t + 0.3);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.connect(g).connect(bgmGain);
      o.start(t);
      o.stop(t + 0.4);
    }

    // 少し先までの音を予約していく（setInterval だけだとタイミングがずれるため）
    function schedule() {
      const beatSec = 60 / song.bpm;
      const ahead = ctx.currentTime + 0.4;
      if (song.seq) return scheduleSeq(beatSec, ahead);
      while (loopStart + scheduledUntil * beatSec < ahead) {
        const inLoop = scheduledUntil % song.loopBeats;
        const t = loopStart + scheduledUntil * beatSec;
        const note = song.notes.get(inLoop);
        if (note) koto(freq(note), t, 0.09);
        if (song.drums === "drive" && inLoop % 1 === 0.5) taiko(t, 0.04); // 裏拍も細かく
        if (Number.isInteger(inLoop)) {
          const bar = Math.floor(inLoop / 4);
          if (inLoop % 2 === 0) koto(freq(song.bass[bar % song.bass.length]), t, 0.06);
          if (song.drums === "drive") {
            taiko(t, inLoop % 4 === 0 ? 0.16 : 0.08); // 毎拍ドン
          } else {
            if (inLoop % 4 === 0) taiko(t, 0.12);
            if (inLoop % 4 === 2) taiko(t, 0.05);
          }
        }
        scheduledUntil += 0.5;
      }
    }

    // 拍の位置を直接書いた曲（song.seq）用。伴奏は 1 小節ごとの低音を 1 拍目に長めに鳴らす
    let seqIdx = 0;
    let seqLoop = 0;
    let bassBar = 0;
    function scheduleSeq(beatSec, ahead) {
      const loopSec = song.loopBeats * beatSec;
      for (;;) {
        const [pos, note, len] = song.seq[seqIdx];
        const t = loopStart + seqLoop * loopSec + pos * beatSec;
        if (t >= ahead) break;
        koto(freq(note), t, 0.09, Math.max(1.4, len * beatSec * 1.2));
        if (++seqIdx >= song.seq.length) { seqIdx = 0; seqLoop++; }
      }
      const bars = song.loopBeats / 4;
      for (;;) {
        const t = loopStart + bassBar * 4 * beatSec;
        if (t >= ahead) break;
        koto(freq(song.bass[bassBar % bars]), t, 0.05, 4 * beatSec);
        bassBar++;
      }
    }

    function bgmStart() {
      if (!enabled || !ctx || bgmTimer || !wanted) return;
      song = SONGS[wanted];
      bgmGain = ctx.createGain();
      bgmGain.gain.value = 0.6;
      bgmGain.connect(ctx.destination);
      loopStart = ctx.currentTime + 0.15;
      scheduledUntil = 0;
      seqIdx = 0;
      seqLoop = 0;
      bassBar = 0;
      schedule();
      bgmTimer = setInterval(schedule, 100);
    }

    function bgmStop() {
      if (!bgmTimer) return;
      clearInterval(bgmTimer);
      bgmTimer = null;
      const g = bgmGain;
      g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08); // 予約済みの音はフェードアウト
      setTimeout(() => g.disconnect(), 600);
    }

    // ---------- 声（音声ファイル） ----------
    // WebAudio で鳴らす（iPhone でもタップの外で鳴らせる）。file:// で開いたときなど
    // 読み込めない場合は <audio> で鳴らす
    const voiceBuf = new Map();
    function loadVoices(urls) {
      if (!ctx) return;
      for (const url of urls) {
        if (voiceBuf.has(url)) continue;
        voiceBuf.set(url, null);
        fetch(url)
          .then((r) => r.arrayBuffer())
          .then((ab) => new Promise((ok, ng) => ctx.decodeAudioData(ab, ok, ng)))
          .then((buf) => voiceBuf.set(url, buf))
          .catch(() => {});
      }
    }
    function voice(url) {
      if (!enabled) return;
      const buf = ctx && voiceBuf.get(url);
      if (buf) {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start();
        duck(buf.duration);
      } else {
        new Audio(url).play().catch(() => {});
      }
    }
    // 声が流れている間だけ BGM を小さくする
    function duck(sec) {
      if (!bgmGain) return;
      const t = ctx.currentTime;
      bgmGain.gain.cancelScheduledValues(t);
      bgmGain.gain.setTargetAtTime(0.25, t, 0.05);
      bgmGain.gain.setTargetAtTime(0.6, t + sec, 0.2);
    }

    // 曲を切り替える。同じ曲なら流し続ける
    function bgm(name) {
      if (wanted === name && bgmTimer) return;
      wanted = name;
      bgmStop();
      bgmStart();
    }

    // アプリを裏に回したら止め、戻ったら最初から再開
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) bgmStop();
      else {
        unlock();
        bgmStart();
      }
    });

    const presets = {
      cracker: () => { noise(0.25, 0.16); noise(0.25, 0.12, 0.09); },
      brush: () => noise(0.22, 0.07), // 筆で「シュッ」
      coin: () => { tone(1319, 0.08, "square", 0.05); tone(1976, 0.25, "triangle", 0.08, 0.07); }, // チャリーン
      tap: () => tone(660, 0.07, "triangle", 0.08),
      hit: () => { tone(880, 0.08, "square", 0.06); tone(1320, 0.1, "triangle", 0.06, 0.04); },
      pon: () => tone(520, 0.12, "triangle", 0.1),
      miss: () => tone(170, 0.3, "sawtooth", 0.08),
      boom: () => { tone(110, 0.4, "sawtooth", 0.15); tone(55, 0.5, "square", 0.1, 0.05); },
      clear: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, "triangle", 0.1, i * 0.11)),
      // 大大吉の演出用
      dodon: () => { tone(90, 0.35, "sine", 0.35); tone(60, 0.5, "sine", 0.35, 0.18); noise(0.15, 0.08); },
      kyuin: () => { sweep(300, 2400, 0.32, "square", 0.05); sweep(450, 3200, 0.32, "sawtooth", 0.03, 0.04); },
      jan: () => { [523, 659, 784, 1047].forEach((f) => tone(f, 0.45, "sawtooth", 0.035)); noise(0.2, 0.1); },
      gekiatsu: () => {
        [392, 494, 587, 784].forEach((f) => tone(f, 0.6, "sawtooth", 0.04));
        tone(98, 0.6, "square", 0.12); noise(0.3, 0.12);
      },
      kakutei: () => {
        [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760, 2093].forEach((f, i) => tone(f, 0.12, "square", 0.04, i * 0.045));
        [1047, 1319, 1568, 2093].forEach((f) => tone(f, 1.2, "triangle", 0.06, 0.5));
      },
      // しゅ～～ん：ゆっくり下がってしぼむ音
      shuun: () => { sweep(1300, 70, 1.3, "triangle", 0.09); sweep(1320, 72, 1.3, "sine", 0.06, 0.02); },
      pushuu: () => { tone(220, 0.08, "square", 0.05); hiss(1.2, 0.35, 5000, 250, 0.04); },
      // 超大吉の昇格演出用
      glitch: () => { for (let k = 0; k < 6; k++) { tone(200 + Math.random() * 1800, 0.05, "square", 0.04, k * 0.07); } noise(0.4, 0.1); },
      // ゴゴゴ…と上がっていく溜めの音（1.3秒）
      tame: () => { sweep(55, 220, 1.3, "sawtooth", 0.07); sweep(110, 660, 1.3, "square", 0.025); noise(1.3, 0.03); },
      zuga: () => { tone(60, 0.7, "sawtooth", 0.2); tone(45, 0.9, "square", 0.12, 0.05); noise(0.4, 0.2); sweep(2400, 600, 0.3, "square", 0.04); },
      superfanfare: () => {
        [523, 659, 784, 1047, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, 0.25, "square", 0.05, i * 0.1));
        [1047, 1319, 1568, 2093].forEach((f) => tone(f, 1.6, "triangle", 0.07, 0.85));
        [2093, 2637, 3136].forEach((f, i) => tone(f, 0.4, "sine", 0.05, 0.85 + i * 0.12));
      },
      // ぷちゅん：テレビが消える音
      puchun: () => { sweep(2600, 300, 0.12, "square", 0.05); noise(0.05, 0.08, 0.1); },
      kira: () => { tone(2637, 0.15, "triangle", 0.06); tone(3520, 0.3, "sine", 0.05, 0.06); },
      fanfare: () =>
        [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, "triangle", 0.1, i * 0.14)),
    };

    return {
      unlock,
      play: (name) => presets[name] && presets[name](),
      duck: (sec) => ctx && duck(sec),
      loadVoices,
      voice,
      get enabled() { return enabled; },
      bgm,
      toggle() {
        enabled = !enabled;
        storage.set("nenga2027-sound", enabled);
        if (enabled) bgmStart();
        else bgmStop();
        return enabled;
      },
    };
  })();

  // iPhone は振動に対応していないので、演出のおまけとしてだけ使う
  const vibrate = (pattern) => {
    if (navigator.vibrate) navigator.vibrate(pattern);
  };

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

  // 要素の上端から画面の下端までの高さ（ブラウザのツールバーを除いた、実際に見えている高さで測る）
  const spaceBelow = (el) => {
    const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    return vh - el.getBoundingClientRect().top;
  };

  // クラッカーで一緒に舞う顔
  const flyingFace = new Image();
  flyingFace.src = "images/flying_face.png";

  // クラッカー：画面の左下と右下から紙吹雪と顔を打ち上げる
  function cracker() {
    sound.play("cracker");
    vibrate([30, 30, 60]);

    const W = window.innerWidth;
    const H = window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    const cv = document.createElement("canvas");
    cv.className = "cracker-canvas";
    cv.width = W * dpr;
    cv.height = H * dpr;
    document.body.appendChild(cv);
    const ctx = cv.getContext("2d");
    ctx.scale(dpr, dpr);

    // 左右の角にクラッカー本体
    const poppers = [-1, 1].map((side) => {
      const el = document.createElement("span");
      el.className = "cracker-emoji " + (side < 0 ? "left" : "right");
      el.textContent = "🎉";
      document.body.appendChild(el);
      return el;
    });

    const colors = ["#c8102e", "#d4a017", "#2a9d8f", "#e76f51", "#457b9d", "#9b5de5", "#ffffff", "#ffd166"];
    const ps = [];
    for (const side of [-1, 1]) {
      for (let i = 0; i < 90; i++) {
        const spread = 0.12 + Math.random() * 0.6;
        const ang = -Math.PI / 2 - side * spread; // 左は右上へ、右は左上へ
        const sp = H * (1.0 + Math.random() * 1.0);
        ps.push({
          x: side < 0 ? 10 : W - 10,
          y: H - 10,
          vx: Math.cos(ang) * sp,
          vy: Math.sin(ang) * sp,
          w: 6 + Math.random() * 7,
          h: 3 + Math.random() * 5,
          rot: Math.random() * Math.PI * 2,
          vr: (Math.random() - 0.5) * 14,
          c: colors[Math.floor(Math.random() * colors.length)],
          round: Math.random() < 0.25,
        });
      }
      // 顔は左右 6 個ずつ。紙吹雪より重く、くるくる回る
      for (let i = 0; i < 6; i++) {
        const ang = -Math.PI / 2 - side * (0.15 + Math.random() * 0.5);
        const sp = H * (1.0 + Math.random() * 0.7);
        ps.push({
          face: true,
          x: side < 0 ? 10 : W - 10,
          y: H - 10,
          vx: Math.cos(ang) * sp,
          vy: Math.sin(ang) * sp,
          size: Math.min(W, H) * (0.12 + Math.random() * 0.08),
          rot: (Math.random() - 0.5) * 1.5,
          vr: (Math.random() - 0.5) * 6,
        });
      }
    }

    const t0 = performance.now();
    let last = t0;
    const LIFE = 3.2;
    function frame(now) {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      const t = (now - t0) / 1000;
      ctx.clearRect(0, 0, W, H);
      ctx.globalAlpha = t > LIFE - 0.8 ? Math.max(0, (LIFE - t) / 0.8) : 1;
      for (const p of ps) {
        p.vx -= p.vx * 1.6 * dt; // 空気抵抗
        p.vy -= p.vy * 1.6 * dt;
        p.vy += H * 0.9 * dt; // 重力
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        if (p.face) {
          if (flyingFace.complete && flyingFace.naturalWidth) {
            const h = p.size;
            const w = (h * flyingFace.naturalWidth) / flyingFace.naturalHeight;
            ctx.drawImage(flyingFace, -w / 2, -h / 2, w, h);
          }
          ctx.restore();
          continue;
        }
        ctx.scale(1, Math.cos(p.rot * 1.3)); // ひらひら
        ctx.fillStyle = p.c;
        if (p.round) {
          ctx.beginPath();
          ctx.arc(0, 0, p.h, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        }
        ctx.restore();
      }
      if (t < LIFE) requestAnimationFrame(frame);
      else {
        cv.remove();
        poppers.forEach((el) => el.remove());
      }
    }
    requestAnimationFrame(frame);
  }

  return {
    games,
    register: (game) => games.push(game),
    storage,
    sound,
    vibrate,
    clamp,
    spaceBelow,
    cracker,
  };
})();
