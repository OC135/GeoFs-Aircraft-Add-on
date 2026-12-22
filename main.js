// ==UserScript==
// @name         GeoFS Playback Ghost (Simple)
// @namespace    https://example.com/geofs-playback-ghost-simple
// @version      1.0.0
// @description  指定したURLのplaybackを自機とは別にゴースト機体として表示。再生/停止ボタンのみのシンプル版
// @author       you
// @match        https://www.geo-fs.com/geofs.php*
// @match        https://*.geo-fs.com/geofs.php*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // =========================================================
  // 設定: 機体レジストリ (aircraft.json + 3Dモデルの組)
  //   機体を増やすときはここに1エントリ追加するだけ。
  //   modelUrl         : 3Dモデル(.glb)のURL
  //   aircraftJsonUrl  : aircraft.jsonのrawURL(あればこれを最優先で取得)。不要なら null
  //   aircraftJsonText : aircraft.jsonの埋め込みテキスト(aircraftJsonUrlが無い/失敗時に使用)
  //   signs            : 回転方向(1/-1)を機体ごとに上書き。キー: flap, airbrake, gear, gearDoor, feather
  //   displayName      : 地図(GeoFSのマップ)のゴーストのツールチップに出す機体名
  //   nativeFrames     : true にすると、aircraft.jsonの動きをGeoFS本体と同じ向き・同じ量で再現する(GeoFS本体のモデルのノードを
  //                      実測した結果に合わせ、回転軸を X→-X, Y→Z, Z→-Y(ノード局所)に変換する。signsの補正は使わない)。
  //                      脚・扉・フラップ・垂直尾翼・はしごなどがおかしい機体で使う。
  //   nativeAxes       : nativeFrames の機体で、aircraft.jsonの回転軸(X/Y/Z)がモデルのノード局所のどの向きに当たるかを
  //                      { X:[x,y,z], Y:[x,y,z], Z:[x,y,z] } で指定する(省略時は F/A-18 と同じ X→-X, Y→Z, Z→-Y)。
  //                      GeoFS本体のモデルを動かして測って決める(B777は X→-X, Y→-Y, Z→-Z)。
  //   engineFan        : { maxRpm, maxDegPerSec } を付けると、エンジンファン(aircraft.jsonのvalue:"prop")を
  //                      記録のエンジン回転数に比例した速さで回す(F-35のリフトファンのようにVTOL専用のものには付けない)
  //   gameAircraftId   : modelUrlが空のときGeoFS内部リストから探すための機体ID(通常は不要)
  // =========================================================
  const AIRCRAFT_REGISTRY = {
    'f35b1': {
      displayName: 'F-35B', // 地図のツールチップに出す機体名
      modelUrl: 'https://oc135.github.io/test6/f35b1.glb',
      aircraftJsonUrl: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/f35baircraft.json',
      aircraftJsonText: null,
      gameAircraftId: null
    },
    // F-35B (VMFA-211塗装)
    'f35b-vmfa211': {
      displayName: 'F-35B', // 地図のツールチップに出す機体名
      modelUrl: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/vmfa211f3501_1.glb',
      aircraftJsonUrl: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/f35baircraft.json',
      aircraftJsonText: null,
      gameAircraftId: null
    },
    // F-35B (VMFA-211塗装・別機体)
    'f35b-vmfa211-03': {
      displayName: 'F-35B', // 地図のツールチップに出す機体名
      modelUrl: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/vmfa211f3503_1.glb',
      aircraftJsonUrl: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/f35baircraft.json',
      aircraftJsonText: null,
      gameAircraftId: null
    },
    // Boeing 737-800 (JAL塗装)
    'b738-jal': {
      displayName: 'Boeing 737-800', // 地図のツールチップに出す機体名
      modelUrl: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/jalb7381.glb',
      aircraftJsonUrl: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/b738aircraft.json',
      aircraftJsonText: null,
      signs: { gear: -1 }, // 回転方向の上書き(flap/airbrake/gear/gearDoor/feather。1か-1)。737は主脚が外側に動いたため反転
      engineFan: { maxRpm: 10000, maxDegPerSec: 1080 }, // エンジンファンをエンジン回転数に合わせて回す(最大回転数での角速度[度/秒])
      gameAircraftId: null
    },
    // F/A-18 (vfa213f18214_1)
    'fa18': {
      displayName: 'F/A-18F', // 地図のツールチップに出す機体名
      nativeFrames: true, // GeoFS本体と同じ向き・量で動かす(回転軸の変換・符号補正なし・delay・scale)
      modelUrl: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/vfa213f18214_1.glb',
      aircraftJsonUrl: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/fa18aircraft.json',
      aircraftJsonText: null,
      engineFan: { maxRpm: 10000, maxDegPerSec: 1080 }, // エンジンファンをエンジン回転数に合わせて回す(最大回転数での角速度[度/秒])
      gameAircraftId: null
    },
    // F/A-18 (vfa213f18201_1) 214号機と同じ形状・ノード構成。aircraft.jsonも共通
    'fa18-201': {
      displayName: 'F/A-18F', // 地図のツールチップに出す機体名
      nativeFrames: true,
      modelUrl: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/vfa213f18201_1.glb',
      aircraftJsonUrl: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/fa18aircraft.json',
      aircraftJsonText: null,
      engineFan: { maxRpm: 10000, maxDegPerSec: 1080 }, // エンジンファンをエンジン回転数に合わせて回す(最大回転数での角速度[度/秒])
      gameAircraftId: null
    },
    // Boeing 777-200ER (ANA塗装) モデルはGeoFS Extra Vehiclesの777-200ER(MirageModels)と同じ作り・同じaircraft.json
    'b772-ana': {
      displayName: 'Boeing 777-200ER', // 地図のツールチップに出す機体名
      nativeFrames: true,
      nativeAxes: { X: [-1, 0, 0], Y: [0, -1, 0], Z: [0, 0, -1] }, // このモデルは全軸が局所軸の逆向き(GeoFS本体で測定)
      modelUrl: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/anab772_1.glb',
      aircraftJsonUrl: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/b772aircraft.json',
      aircraftJsonText: null,
      engineFan: { maxRpm: 10000, maxDegPerSec: 1080 }, // エンジンファンをエンジン回転数に合わせて回す(最大回転数での角速度[度/秒])
      gameAircraftId: null
    },
    // KC-135R (hhkc135r_1)
    'kc135r': {
      displayName: 'KC-135R', // 地図のツールチップに出す機体名
      modelUrl: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/hhkc135r_1.glb',
      aircraftJsonUrl: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/kc135raircraft.json',
      aircraftJsonText: null,
      engineFan: { maxRpm: 10000, maxDegPerSec: 1080 },
      // モデル上のファン本体(fan_left.00N)。aircraft.jsonのfan_*は名前がモデルと合わないため、ここで直接指定する
      fanNodes: [
        { node: 'fan_left.001', axis: 'Y', ratio: -1 },
        { node: 'fan_left.002', axis: 'Y', ratio: -1 },
        { node: 'fan_left.003', axis: 'Y', ratio: -1 },
        { node: 'fan_left.004', axis: 'Y', ratio: -1 },
      ],
      gameAircraftId: null
    },
    // F-35B (nof35_1)
    'f35b-nof35': {
      displayName: 'F-35B', // 地図のツールチップに出す機体名
      modelUrl: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/nof35_1.glb',
      aircraftJsonUrl: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/f35baircraft.json',
      aircraftJsonText: null,
      signs: { vtol: -1 }, // VTOLのノズル等の回転方向を反転(1か-1)
      gameAircraftId: null
    },
    // 川崎 C-1 (aircraft.jsonはrawURLから取得)
    'c1': {
      displayName: 'Kawasaki C-1', // 地図のツールチップに出す機体名
      modelUrl: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/acftc17.glb',
      aircraftJsonUrl: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/c1aircraft.json',
      aircraftJsonText: null,
      engineFan: { maxRpm: 10000, maxDegPerSec: 1080 }, // エンジンファンをエンジン回転数に合わせて回す(最大回転数での角速度[度/秒])
      gameAircraftId: null
    }
  };

  // =========================================================
  // 設定: 同時に表示するplaybackの一覧
  //   playbackを増やすときはここに1行追加するだけ。
  //   aircraft には AIRCRAFT_REGISTRY のキーを指定する。
  //   syncGroup を同じ文字列にしたplaybackは、長さが違っても同じシークバー/周期に揃えて再生し、
  //   短い方は最後の位置で待機する。
  //   記録の途切れ(ポーズ中の空白)は、既定ですべて再生時間から詰める。詰めたくないplaybackにだけ
  //   collapseGaps: false を付ける(別のplaybackの基準にする場合など)。
  //   vtolTakeoff: { nozzleScale: 0.5 } を付けると、離陸の間だけVTOLモードをオンにし、ノズル角度を
  //   既定の0.5倍にする(離陸=地面付近でエンジン高回転〜ギアが上がり切るまで)。VTOLモードは、
  //   推力が全開になる2秒前(deployedBeforeFullSec)までに展開し切る。
  //   fillGapsFrom に別playbackの表示名を指定すると、飛行中に記録が途切れた区間を、その
  //   playbackの速度・高度で埋める(相対時刻で対応づける)。
  //   表示名(label)は省略するとURLのファイル名(例: testplayback7.json)になる。変えたい時だけ label: '名前' を足す。
  // =========================================================
  const PLAYBACK_REGISTRY = [
    { aircraft: 'c1', url: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/RJTJ_C1_1.json', syncGroup: 'rjtj-c1' },
    { aircraft: 'c1', url: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/RJTJ_C1_2.json', syncGroup: 'rjtj-c1' },
    { aircraft: 'f35b-nof35', url: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/RJTA_F35_1.json', vtolTakeoff: { nozzleScale: 0.5, startSec: 915, untilSec: 970 } },
    { aircraft: 'f35b-nof35', url: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/RJTA_F35_2.json', vtolTakeoff: { nozzleScale: 0.5, startSec: 920, untilSec: 979 } },
    { aircraft: 'f35b-nof35', url: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/RJTA_F35_3.json', vtolTakeoff: { nozzleScale: 0.5, startSec: 925, untilSec: 987 } },
    { aircraft: 'fa18', url: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/RJTA_F18_1.json' },
    { aircraft: 'fa18-201', url: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/RJTA_F18_2.json' },
    { aircraft: 'b772-ana', url: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/RJTT_B772_ANA_1.json' },
    { aircraft: 'kc135r', url: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/RJTY_KC135R_1.json', syncGroup: 'rjty' },
    { aircraft: 'b738-jal', url: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/RJBD_B738_1.json' },
    { aircraft: 'f35b-vmfa211', url: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/RJTY_F35_1.json', syncGroup: 'rjty', fillGapsFrom: 'RJTY_F35_2.json', collapseGaps: false },
    { aircraft: 'f35b-vmfa211-03', url: 'https://raw.githubusercontent.com/OC135/test8/refs/heads/main/RJTY_F35_2.json', syncGroup: 'rjty' }
  ];


  // ゴーストモデルへのテクスチャ適用は、他アドオン(livery selector)の干渉により
  // 意図通りに表示できなかったため見送っている。

  // フラップの生値(ct配列)がどのインデックスに入っているか。
  // 実データ観察により、aircraft.jsonの"flapsSteps"と値の範囲が一致することを確認済み。
  const FLAP_CT_INDEX = 5;

  // エアブレーキの生値(ct配列)がどのインデックスに入っているかは未確定(候補: 3, 6, 7)。
  // 記録中に実際にエアブレーキを使ったタイミングと、起動時にコンソールへ出る
  // "ct配列 各インデックスの値の範囲"のログを見比べて特定してください。
  // ct[7]は「ブレーキ操作時にも動いてしまう」ことから、エアブレーキではなく
  // ホイールブレーキ(ブレーキペダル)である可能性が高いと判明したため、
  // 残る未確認の候補ct[6]に変更している。
  const AIRBRAKE_CT_INDEX = 6;

  // ランディングギアの生値(ct配列)がどのインデックスに入っているか。
  // 実際のプレイバックで「ギアが動いている最中(19.1秒)」にct[4]が0.213という
  // 中間値(0〜1へ6秒かけて遷移する仕様と一致)だったため、これをギアの値として採用。
  const GEAR_CT_INDEX = 4;

  // この機体はVTOL機で、ct[3]は排気ノズルの切り替え("optionalAnimatedPartPosition")
  // を表していると推測される(離陸直後に0→1へ切り替わるタイミングから)。
  const VTOL_CT_INDEX = 3;

  // フラップ/エアブレーキの回転方向がGeoFS本来の見た目と逆になる場合、
  // それぞれ -1 に設定すると反転する(逆に、直したら他方が変になった場合は
  // 1 に戻して試してください)。
  const FLAP_ROTATION_SIGN = -1;
  // フラップの動く量を調整する倍率(1.0が本来の量、0.5で半分になる)
  const FLAP_AMOUNT_SCALE = 1.0;
  const AIRBRAKE_ROTATION_SIGN = -1;
  const GEAR_ROTATION_SIGN = 1;
  // ギアのドア(カバー)は、脚本体と向きが逆に見えたため、別の符号で個別に反転できるようにする。
  const GEAR_DOOR_ROTATION_SIGN = -1;
  const VTOL_ROTATION_SIGN = 1;
  // VTOLモードで向きを変える「ノズル本体」のノード名(角度の倍率をかける対象)
  const VTOL_NOZZLE_NODES = ['engine', 'vtol', 'afterburner'];
  const FEATHER_ROTATION_SIGN = -1;

  // エンジン回転数(RPM)がstate配列(st)のどこに入っているか。
  // aircraft.jsonの minRPM:1000, maxRPM:10000 と値の範囲が一致することを想定した暫定値。
  // 違う場合はUIパネルのct表示を参考に調整してください(stの値も今後表示対象に含める予定)。
  const ST_RPM_INDEX = 3;

  // =========================================================
  // GeoFSネイティブのフライトレコーダー(tape)形式をゴースト再生用に変換する
  // "co"の4〜6番目(姿勢角と思われる値)は非公開仕様で確証が持てないため使用しない。
  // 代わりに緯度経度の変化から進行方向(heading)を、高度変化から機首上げ角(pitch)を算出する。
  // ロール(バンク角)は正確な推定ができないため0固定にしている。
  // =========================================================
  function toRad(deg) { return (deg * Math.PI) / 180; }


  // =========================================================
  // MODULE: TapeModule
  //   GeoFS tape形式 → ゴースト再生用サンプル列への変換
  // =========================================================
  const TapeModule = (function () {
  function bearingRad(lat1, lon1, lat2, lon2) {
    const phi1 = toRad(lat1);
    const phi2 = toRad(lat2);
    const dLon = toRad(lon2 - lon1);
    const y = Math.sin(dLon) * Math.cos(phi2);
    const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
    return Math.atan2(y, x); // 北=0, 東回り正 (ラジアン) ... CesiumのHeadingと同じ規約
  }

  function haversineMeters(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }

  // バンク角の上限(安全のためのクランプ)。これを超える急旋回は現実的でないため頭打ちにする。
  const MAX_BANK_DEG = 60;
  // バンク角の向きがGeoFS本来の見た目と逆になる場合は -1 に変更する。
  const BANK_ROTATION_SIGN = -1;
  const G_MPS2 = 9.81;
  // 地上走行(タキシング)中は車輪で支えられているため、どれだけ機首を振っても
  // 物理的にはバンクしない。この速度(m/s)未満ではバンク角を0に近づけ、
  // SPEED_GATE_HIGH以上で通常の協調旋回の式をそのまま使う(間は線形補間)。
  const SPEED_GATE_LOW = 8;   // 約15ノット未満はバンク無し
  const SPEED_GATE_HIGH = 20; // 約39ノット以上で通常通り
  // 離陸滑走中は速度が出ていても地上にいる間はバンクしないはずなので、
  // 出発地点からの高度差(疑似AGL)でも別途ゲートする。両方の条件を満たしたときのみ
  // フルのバンク角になる。
  const AGL_GATE_LOW = 3;   // これ未満(m)は地上とみなしバンク無し
  const AGL_GATE_HIGH = 15; // これ以上(m)で通常通り

  function convertGeofsTapeToSamples(tapeData) {
    const tape = tapeData && tapeData.tape;
    if (!Array.isArray(tape) || tape.length < 2) {
      throw new Error('tape配列が見つからないか、サンプル数が不足しています');
    }
    const t0 = tape[0].ti;

    // 停止中などで進行方向が定まらない間の機首方位は、playbackの最初のco[3](方位角・度)を使う。
    // (従来は0=真北固定だったため、出現直後に全機が北を向いていた)
    const firstCo = tape[0].co;
    const initialHeading = (firstCo && Number.isFinite(firstCo[3])) ? toRad(firstCo[3]) : 0;

    const HEADING_BLEND_LOW = 10;  // m/s 以下は記録された方位(co[3])を使う
    const HEADING_BLEND_HIGH = 25; // m/s 以上は位置から求めた進行方向を使う

    // --- パス1: 位置・進行方向(heading)・機首上げ角(pitch)・対地速度を計算 ---
    const raw = [];
    for (let i = 0; i < tape.length; i++) {
      const co = tape[i].co;
      if (!co || co.length < 3) continue;
      const lat = co[0], lon = co[1], alt = co[2];

      let heading, pitch, speed, dt;
      if (i < tape.length - 1) {
        const nextCo = tape[i + 1].co;
        dt = (tape[i + 1].ti - tape[i].ti) / 1000;
        const dist = haversineMeters(lat, lon, nextCo[0], nextCo[1]);
        speed = dt > 0 ? dist / dt : 0; // m/s
        // 機首方位: 低速(地上走行・プッシュバック等)では位置の変化から出した進行方向が機首の向きと
        // 一致しない(後退すると180度逆になる)ので、記録されている方位co[3]を使う。
        // 高速では従来どおり進行方向を使い、中間は滑らかに混ぜる。
        const tapeHeading = Number.isFinite(co[3]) ? toRad(co[3]) : null;
        const moveHeading = dist > 0.05 ? bearingRad(lat, lon, nextCo[0], nextCo[1]) : null;
        if (tapeHeading === null) {
          heading = moveHeading !== null ? moveHeading : (raw.length ? raw[raw.length - 1].heading : initialHeading);
        } else if (moveHeading === null) {
          heading = tapeHeading;
        } else {
          const w = Math.min(1, Math.max(0, (speed - HEADING_BLEND_LOW) / (HEADING_BLEND_HIGH - HEADING_BLEND_LOW)));
          let diff = moveHeading - tapeHeading;
          while (diff > Math.PI) diff -= 2 * Math.PI;
          while (diff < -Math.PI) diff += 2 * Math.PI;
          heading = tapeHeading + w * diff;
        }
        const altDelta = nextCo[2] - alt; // メートル
        pitch = dist > 0.05 ? Math.atan2(altDelta, dist) : 0;
      } else {
        heading = Number.isFinite(co[3]) ? toRad(co[3]) : (raw.length ? raw[raw.length - 1].heading : initialHeading);
        pitch = raw.length ? raw[raw.length - 1].pitch : 0;
        speed = raw.length ? raw[raw.length - 1].speed : 0;
        dt = raw.length ? raw[raw.length - 1].dt : 1;
      }

      raw.push({
        t: (tape[i].ti - t0) / 1000,
        lla: [lat, lon, alt],
        heading, pitch, speed, dt,
        // 記録されているバンク角co[5](度)。位置から推定した値とほぼ一致(相関0.97)するため、あれば優先して使う。
        // 符号は従来の推定値(BANK_ROTATION_SIGN適用後)と同じ向きなのでそのままラジアンにすればよい。
        tapeRoll: Number.isFinite(co[5]) ? toRad(co[5]) : null,
        // 記録されている機首の上下角co[4](度)。飛行経路角と相関0.89〜0.99・傾き約-1で符号だけ逆なので、
        // 符号を反転して使う(機首上げが正)。あれば高度差からの推定より優先する。
        tapePitch: Number.isFinite(co[4]) ? -toRad(co[4]) : null,
        ct: Array.isArray(tape[i].ct) ? tape[i].ct.slice() : [],
        st: Array.isArray(tape[i].st) ? tape[i].st.slice() : []
      });
    }

    // --- パス2a: 各サンプルの旋回角速度(turnRate)を計算 ---
    // heading(進行方向)は緯度経度から算出しているためGPS的なノイズの影響を受けやすく、
    // 隣接1サンプルだけで差分を取ると、直進中でも小さな位置ノイズで旋回角速度が過大に
    // 出てしまうことがある。そのため、後段(パス2b)で移動平均をかけてから使う。
    const rawTurnRate = raw.map(() => 0);
    for (let i = 0; i < raw.length - 1; i++) {
      if (raw[i].dt > 0.01) {
        let dHeading = raw[i + 1].heading - raw[i].heading;
        while (dHeading > Math.PI) dHeading -= 2 * Math.PI;
        while (dHeading < -Math.PI) dHeading += 2 * Math.PI;
        rawTurnRate[i] = dHeading / raw[i].dt; // rad/s
      }
    }
    if (raw.length > 1) rawTurnRate[raw.length - 1] = rawTurnRate[raw.length - 2];

    // --- パス2b: turnRateを前後数サンプルの移動平均で平滑化する(ノイズ除去) ---
    // 窓を広げすぎると本物の急旋回のピークまでなまってしまうため、狭めにしている
    // (地上走行時のノイズは後段の速度ゲートで別途抑える)。
    const SMOOTH_WINDOW = 1; // 前後1サンプルずつ(計3サンプル程度)を平均
    const smoothedTurnRate = raw.map((_, i) => {
      let sum = 0, count = 0;
      for (let k = -SMOOTH_WINDOW; k <= SMOOTH_WINDOW; k++) {
        const idx = i + k;
        if (idx >= 0 && idx < rawTurnRate.length) { sum += rawTurnRate[idx]; count++; }
      }
      return count ? sum / count : 0;
    });

    // --- パス2c: 協調旋回の近似式 bank = atan2(速度 × 旋回角速度, 重力加速度) でバンク角を算出 ---
    // 速度ゲートとAGLゲートの両方を満たしたときのみフルのバンク角にする
    // (離陸滑走のように速度は出ていても地上にいる間はバンクさせないため)。
    const maxBankRad = toRad(MAX_BANK_DEG);
    const groundAlt = Math.min(...raw.slice(0, Math.min(5, raw.length)).map(r => r.lla[2]));

    // --- 機首上げ角(pitch) ---
    // 記録(co[4])があればそれをそのまま使う。無い記録のときだけ、以下の推定(地上ノイズ対策付き)を使う。
    // --- (推定の場合の)地上ノイズ対策 ---
    // pitchは高度差/水平距離から求めているため、地上で低速のとき(水平距離が極小)は
    // 高度の僅かなブレで±90度近くまで激しく振れてしまう。そこで、
    //  1) 前後数サンプルで移動平均して細かいブレを均し、
    //  2) 低速(PITCH_GATE_LOW未満)ではpitchを0に、PITCH_GATE_HIGH以上で通常通りになるよう
    //     線形に絞る(地上走行中は機体が水平のまま走る)。
    const PITCH_SMOOTH_WINDOW = 3;
    const PITCH_GATE_LOW = 5;   // m/s 未満は水平固定
    const PITCH_GATE_HIGH = 15; // m/s 以上でフルに反映
    const pitchSmoothed = raw.map((_, i) => {
      let sum = 0, count = 0;
      for (let k = -PITCH_SMOOTH_WINDOW; k <= PITCH_SMOOTH_WINDOW; k++) {
        const idx = i + k;
        if (idx >= 0 && idx < raw.length) { sum += raw[idx].pitch; count++; }
      }
      return count ? sum / count : 0;
    });
    for (let i = 0; i < raw.length; i++) {
      const sp = raw[i].speed;
      const g = sp <= PITCH_GATE_LOW ? 0 : (sp >= PITCH_GATE_HIGH ? 1 : (sp - PITCH_GATE_LOW) / (PITCH_GATE_HIGH - PITCH_GATE_LOW));
      raw[i].pitch = raw[i].tapePitch !== null ? raw[i].tapePitch : pitchSmoothed[i] * g;
    }

    for (let i = 0; i < raw.length; i++) {
      const speed = raw[i].speed;
      let speedGate;
      if (speed <= SPEED_GATE_LOW) speedGate = 0;
      else if (speed >= SPEED_GATE_HIGH) speedGate = 1;
      else speedGate = (speed - SPEED_GATE_LOW) / (SPEED_GATE_HIGH - SPEED_GATE_LOW);

      const agl = raw[i].lla[2] - groundAlt;
      let aglGate;
      if (agl <= AGL_GATE_LOW) aglGate = 0;
      else if (agl >= AGL_GATE_HIGH) aglGate = 1;
      else aglGate = (agl - AGL_GATE_LOW) / (AGL_GATE_HIGH - AGL_GATE_LOW);

      // 記録されたバンク角があればそれをそのまま使う(空中から始まる記録でも、離陸・着陸でも正しく反映される)。
      // 無い記録のときだけ、協調旋回の式による推定値(速度/高度ゲート付き)を使う。
      if (raw[i].tapeRoll !== null) {
        raw[i].roll = raw[i].tapeRoll;
        continue;
      }
      const gate = speedGate * aglGate;
      const bank = Math.atan2(speed * smoothedTurnRate[i], G_MPS2) * BANK_ROTATION_SIGN * gate;
      raw[i].roll = Math.max(-maxBankRad, Math.min(maxBankRad, bank));
    }

    return raw.map(r => ({
      t: r.t,
      lla: r.lla,
      htr: [r.heading, r.pitch, r.roll],
      ct: r.ct,
      st: r.st
    }));
  }

  function parseSamples(raw) {
    if (raw && Array.isArray(raw.tape)) {
      return convertGeofsTapeToSamples(raw);
    }
    if (Array.isArray(raw) && raw.length && raw[0].lla) {
      return raw;
    }
    throw new Error('データ形式が不正です（GeoFSのtape形式、またはsamples配列のJSONを指定してください）');
  }

    // ---------------------------------------------------------
    // 記録が途切れた区間(ギャップ)を、別のplayback(reference)の速度・高度で埋める。
    // 2つのplaybackは「再生開始からの相対時刻」で対応しているものとして扱う
    // (referenceはsamplesを相対時刻で比較する前提)。
    //  - 対象は、ギャップ直前に動いていた(速度がminSpeed以上)区間だけ。停止中の空白は埋めても
    //    見た目が変わらないので何もしない。
    //  - 埋める区間では、ギャップ直前の機首方位のまま、referenceの対地速度で直進させ、
    //    高度はギャップ開始時の高度にreferenceの高度変化を足した値にする。
    //  - ct/st(ギア・フラップ・エンジン等)はギャップ直前の値のまま維持する。
    // 戻り値: 埋めたギャップの数。samplesは破壊的に更新される。
    // ---------------------------------------------------------
    function fillGapsFromReference(samples, refSamples, opts) {
      const minGapSec = (opts && opts.minGapSec) || 5;
      const minSpeed = (opts && opts.minSpeed) || 20; // m/s (飛行中のみ対象。地上走行は対象外)
      const R = 6371000;
      function refAt(t) { // refSamplesの時刻tにおける最寄りサンプル
        let lo = 0, hi = refSamples.length - 1;
        while (lo < hi) { const m = (lo + hi) >> 1; if (refSamples[m].t < t) lo = m + 1; else hi = m; }
        return lo;
      }
      function refGroundSpeed(i) {
        const a = refSamples[Math.max(0, i - 1)], b = refSamples[Math.min(refSamples.length - 1, i + 1)];
        const dt = b.t - a.t;
        return dt > 0 ? haversineMeters(a.lla[0], a.lla[1], b.lla[0], b.lla[1]) / dt : 0;
      }
      const out = [];
      let filled = 0;
      for (let i = 0; i < samples.length; i++) {
        out.push(samples[i]);
        const a = samples[i], b = samples[i + 1];
        if (!b || b.t - a.t < minGapSec) continue;
        const prev = samples[Math.max(0, i - 1)];
        const dtPrev = a.t - prev.t;
        const speedBefore = dtPrev > 0 ? haversineMeters(prev.lla[0], prev.lla[1], a.lla[0], a.lla[1]) / dtPrev : 0;
        if (speedBefore < minSpeed) continue; // 停止中の空白は対象外
        const k0 = refAt(a.t), k1 = refAt(b.t);
        if (k1 - k0 < 2) continue; // referenceにその区間のデータが無い
        let lat = a.lla[0], lon = a.lla[1];
        const heading = a.htr[0];
        const refAlt0 = refSamples[k0].lla[2], refAlt1 = refSamples[k1].lla[2];
        let lastT = a.t, lastLla = a.lla.slice();
        for (let k = k0 + 1; k < k1; k++) {
          const t = refSamples[k].t;
          if (t <= a.t || t >= b.t - 0.01) continue;
          const dt = t - lastT;
          const d = refGroundSpeed(k) * dt;        // この刻みで進む距離(m)
          const ang = d / R;
          const phi1 = toRad(lat), lam1 = toRad(lon);
          const phi2 = Math.asin(Math.sin(phi1) * Math.cos(ang) + Math.cos(phi1) * Math.sin(ang) * Math.cos(heading));
          const lam2 = lam1 + Math.atan2(Math.sin(heading) * Math.sin(ang) * Math.cos(phi1), Math.cos(ang) - Math.sin(phi1) * Math.sin(phi2));
          lat = phi2 * 180 / Math.PI; lon = lam2 * 180 / Math.PI;
          // 高度はreferenceの高度の形に従いつつ、ギャップの両端(a/b)の高度とつながるように補正する
          const w = (t - a.t) / (b.t - a.t);
          const alt = refSamples[k].lla[2] + (1 - w) * (a.lla[2] - refAlt0) + w * (b.lla[2] - refAlt1);
          const pitch = d > 0.05 ? Math.atan2(alt - lastLla[2], d) : 0;
          out.push({ t, lla: [lat, lon, alt], htr: [heading, pitch, 0], ct: a.ct.slice(), st: a.st.slice() });
          lastT = t; lastLla = [lat, lon, alt];
        }
        filled++;
      }
      samples.length = 0;
      out.forEach(x => samples.push(x));
      return filled;
    }

    // ---------------------------------------------------------
    // 記録の途切れ(GeoFSのポーズ等でtapeの時刻が飛んでいる区間)を、再生時間から取り除く。
    // 別のplaybackのゴーストを再生しながら録ったplaybackは、ポーズ中はそのゴーストも止まって
    // いたので、自分のポーズ分を詰めると元のplaybackと時間が合う。
    // minGapSec(既定2秒)以上のサンプル間隔を、stepSecに短縮する(以降のtも前倒しになる)。
    // 戻り値: 取り除いた合計秒数。samplesは破壊的に更新される。
    // ---------------------------------------------------------
    function collapseGaps(samples, minGapSec, stepSec) {
      const min = minGapSec || 2, step = stepSec || 0.3; // 通常のサンプル間隔は約0.26秒なので、2秒以上は途切れとみなす
      let removed = 0;
      let prevOrig = samples.length ? samples[0].t : 0;
      for (let i = 0; i < samples.length; i++) {
        const orig = samples[i].t;
        const dt = orig - prevOrig;
        prevOrig = orig;
        if (i > 0 && dt >= min) removed += dt - step;
        samples[i].t = orig - removed;
      }
      return removed;
    }

    // ---------------------------------------------------------
    // 離陸の間だけ垂直離着陸(VTOL)モードをオンにする印(sample.vtol: 0〜1)を付ける。
    //  離陸の開始: 地面付近(高度が地面+groundMarginM以内)でエンジン回転(st[3])がtakeoffRpm以上
    //  離陸の終了: ギアが上がり切る(ct[4]がgearUpThreshold以上)まで。
    //  VTOLモードは、推力が全開(回転がfullRpm以上)になる deployedBeforeFullSec 秒前までに展開し切る
    //  (展開は rampSec かけて 0→1。終了に向けても rampSec かけて 1→0 になり、急に動かない)。
    //  リフトファンは vtol に応じて fanDegPerSec(度/秒)で回し、積算角度を sample.vtolFan に入れる。
    // opts.nozzleScale: ノズル角度の倍率(例: 0.5 = 既定の半分)
    // opts.startSec: この再生秒から展開を始める(例: 915)。省略時は推力全開の少し前
    // opts.untilSec: この再生秒まで展開したままにする(例: 970)。省略時はギアが上がり切るまで
    // opts.rampSec: 展開・格納にかける秒数(既定5)
    // 戻り値: 印を付けた離陸の回数。
    // ---------------------------------------------------------
    function markTakeoffVtol(samples, opts) {
      const o = Object.assign({ nozzleScale: 1, takeoffRpm: 5000, groundMarginM: 5, gearUpThreshold: 0.99, rampSec: 5, fullRpm: 8900, deployedBeforeFullSec: 2, maxSec: 90, fanDegPerSec: 900 }, opts || {});
      if (samples.length < 2) return 0;
      // 地面の高度の目安: 全体の高度の下位2%点
      const alts = samples.map(x => x.lla[2]).sort((x, y) => x - y);
      const ground = alts[Math.floor(alts.length * 0.02)];
      let count = 0, i = 0;
      while (i < samples.length) {
        const sm = samples[i];
        const onGround = sm.lla[2] - ground <= o.groundMarginM;
        const rpm = (sm.st && sm.st[3]) || 0;
        const gearDown = ((sm.ct && sm.ct[4]) || 0) < o.gearUpThreshold;
        if (!(onGround && rpm >= o.takeoffRpm && gearDown)) { i++; continue; }
        // 一瞬だけ回転が跳ねるノイズを除くため、約1.5秒間ずっと高回転が続くことを条件にする
        let sustained = true;
        for (let k = i; k < samples.length && samples[k].t - sm.t < 1.5; k++) {
          if (((samples[k].st && samples[k].st[3]) || 0) < o.takeoffRpm) { sustained = false; break; }
        }
        if (!sustained) { i++; continue; }
        const tThrust = sm.t;                 // 推力を上げ始める時刻
        // 推力が全開(fullRpm以上)になる時刻。見つからなければ推力を上げ始めた時刻で代用する
        let tFull = tThrust;
        for (let k = i; k < samples.length && samples[k].t - tThrust < o.maxSec; k++) {
          if (((samples[k].st && samples[k].st[3]) || 0) >= o.fullRpm) { tFull = samples[k].t; break; }
        }
        // VTOLの動き出し: startSecが指定されていればその再生秒、なければ「全開のdeployedBeforeFullSec秒前に展開し切る」時刻
        const tStart = (o.startSec != null && o.startSec < tThrust) ? o.startSec : tFull - o.deployedBeforeFullSec - o.rampSec;
        let i0 = i;
        while (i0 > 0 && samples[i0 - 1].t >= tStart) i0--;
        let j = i;
        while (j < samples.length - 1 && !(((samples[j].ct && samples[j].ct[4]) || 0) >= o.gearUpThreshold) && samples[j].t - tThrust < o.maxSec) j++;
        // 終了時刻: 既定は「ギアが上がり切る時刻」。untilSecが指定されていれば、その再生秒まで展開したままにし、
        // そこから rampSec かけて格納する(格納の終わりが tEnd)。
        let tEnd = samples[j].t;
        let tHoldEnd = tEnd - o.rampSec; // この時刻までは展開したまま
        if (o.untilSec != null && o.untilSec > tStart) {
          tHoldEnd = o.untilSec;
          tEnd = o.untilSec + o.rampSec;
          while (j < samples.length - 1 && samples[j].t < tEnd) j++;
        }
        let fan = 0;
        for (let k = i0; k <= j; k++) {
          const t = samples[k].t;
          const v = Math.max(0, Math.min(1, (t - tStart) / o.rampSec, 1 - (t - tHoldEnd) / o.rampSec));
          if (k > i0) fan += v * o.fanDegPerSec * (t - samples[k - 1].t);
          samples[k].vtol = v;
          samples[k].vtolNozzleScale = o.nozzleScale;
          samples[k].vtolFan = fan;
        }
        count++;
        i = j + 1;
      }
      return count;
    }

    // エンジンファンの積算角度(度)を sample.fan に入れる。
    // 角速度 = 記録のエンジン回転数 / maxRpm * maxDegPerSec。実際の回転数では速すぎてコマ送りのように見えるので、
    // 最大回転数でも見て回転が分かる速さ(maxDegPerSec)に落としている。
    function markEngineFan(samples, opts) {
      const maxRpm = (opts && opts.maxRpm) || 10000;
      const maxDeg = (opts && opts.maxDegPerSec) || 1080;
      let fan = 0;
      for (let i = 0; i < samples.length; i++) {
        if (i > 0) {
          const dt = Math.max(0, samples[i].t - samples[i - 1].t);
          const rpm = (samples[i].st && samples[i].st[3]) || 0;
          fan += Math.min(1.2, Math.max(0, rpm / maxRpm)) * maxDeg * dt;
        }
        samples[i].fan = fan;
      }
    }

    return { parseSamples, fillGapsFromReference, collapseGaps, markTakeoffVtol, markEngineFan };
  })();


  // =========================================================
  // MODULE: AircraftModule
  //   aircraft.json/3Dモデルの解決とパーツアニメーション(レジストリ方式)
  // =========================================================
  const AircraftModule = (function () {
  // =========================================================
  // playbackの"aircraft"フィールド(機体ID)から、実際の3Dモデルを解決する。
  // GeoFSの内部データ構造(geofs.aircraft.list等)は非公開で、バージョンにより
  // プロパティ名が変わりうるため、いくつかの候補を総当りで試す防御的な実装にしている。
  // 失敗した場合はconsole.warnに詳細を出すので、devtoolsのコンソールで
  // 実際のデータ構造を確認して AIRCRAFT_REGISTRY の modelUrl を設定することもできる。
  // =========================================================
  async function resolveAircraftModelUrl(entry) {
    const aircraftId = entry.gameAircraftId;
    if (entry.modelUrl) {
      console.log('[Playback Ghost] レジストリのmodelUrlを使用します:', entry.modelUrl);
      return entry.modelUrl;
    }

    const aircraftNs = window.geofs && window.geofs.aircraft;
    if (!aircraftNs) {
      console.warn('[Playback Ghost] window.geofs.aircraft が見つかりません。');
      return null;
    }

    // GeoFSのバージョンによって呼び名が違う可能性があるので候補を総当り
    const list = aircraftNs.list || aircraftNs.definitions || aircraftNs.instances || aircraftNs.all;
    if (!list) {
      console.warn('[Playback Ghost] 機体リスト(geofs.aircraft.list等)が見つかりませんでした。',
        'devtoolsコンソールで window.geofs.aircraft を調べて、正しいプロパティ名を確認してください。');
      return null;
    }

    const idStr = String(aircraftId);

    // パターンA: list["28"] のようにIDをキーとするオブジェクト(LiverySelector等のairline.jsonと同じ流儀)
    let match = !Array.isArray(list) ? (list[idStr] || list[aircraftId]) : null;

    // パターンB: 配列 or {何かのキー: {id, aircraftId, code, ...}} で中にid相当のフィールドを持つ
    if (!match) {
      const entries = Array.isArray(list) ? list : Object.values(list);
      match = entries.find(e =>
        e && (String(e.id) === idStr || String(e.aircraftId) === idStr || String(e.code) === idStr)
      );
    }

    if (!match) {
      console.warn('[Playback Ghost] aircraft id =', aircraftId, 'に一致する機体が見つかりませんでした。', list);
      return null;
    }
    console.log('[Playback Ghost] 機体候補を発見:', match);

    // matchが文字列そのもの(パス直書き)のケースにも対応
    const basePath = typeof match === 'string'
      ? match
      : (match.path || match.folder || match.url || match.definitionPath || match.definitionURL);
    if (!basePath) {
      console.warn('[Playback Ghost] 機体のパス情報が見つかりませんでした:', match);
      return null;
    }

    const defUrl = /\.json($|\?)/.test(basePath) ? basePath : basePath.replace(/\/?$/, '/') + 'aircraft.json';

    try {
      const res = await fetch(defUrl, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status} (${defUrl})`);
      const def = await res.json();
      console.log('[Playback Ghost] aircraft.json 取得成功:', defUrl, def);

      // モデルファイル参照の候補も総当り(バージョン差異を吸収するため)
      const modelFile =
        def.model ||
        def.modelFile ||
        def.multiplayerModel ||
        def.object3d ||
        (def.parts && def.parts.body && def.parts.body.model);

      if (!modelFile) {
        console.warn('[Playback Ghost] aircraft.json内にモデルファイル参照が見つかりませんでした。',
          '中身を確認して、該当するフィールド名を教えてください:', def);
        return null;
      }

      const modelUrl = new URL(modelFile, defUrl).href;
      console.log('[Playback Ghost] 解決されたモデルURL:', modelUrl);
      return modelUrl;
    } catch (err) {
      console.warn('[Playback Ghost] aircraft.json の取得に失敗しました:', err);
      return null;
    }
  }

  // =========================================================
  // aircraft.jsonを解析してフラップ/エアブレーキのアニメーション定義を取得する。
  // これはGeoFSの実際のaircraft.jsonスキーマ(partsの各要素が node/animations を持ち、
  // animations[].value に "flapsPosition" や "airbrakesPosition" のような
  // 正規化済み(0〜1)の制御チャンネル名が入っている)に基づく、確証のある実装。
  //   - part.node が無ければ、GeoFSの規約通り part.name がそのままノード名になる
  //   - ratioは「value(0〜1) × ratio = 回転角度(度)」という意味
  //   - fmin/fmaxがあれば、そのpartの回転角度をその範囲にクランプする
  // =========================================================
  async function loadAnimationDefinitions(modelUrl, entry) {
    let def;

    // 1) レジストリにaircraftJsonUrl(rawURL)があればそれを最優先で取得
    if (entry && entry.aircraftJsonUrl) {
      try {
        const res = await fetch(entry.aircraftJsonUrl, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status} (${entry.aircraftJsonUrl})`);
        def = await res.json();
        console.log('[Playback Ghost] aircraft.json をURLから取得しました:', entry.aircraftJsonUrl);
      } catch (err) {
        console.warn('[Playback Ghost] aircraftJsonUrl の取得に失敗。埋め込み/フォルダ探索にフォールバックします:', err);
      }
    }

    // 2) 埋め込みテキスト
    if (!def && entry && entry.aircraftJsonText) {
      try {
        def = JSON.parse(entry.aircraftJsonText);
        console.log('[Playback Ghost] 埋め込み済みのaircraft.jsonを使用します(モデルと同じフォルダへのfetchはスキップ)。');
      } catch (err) {
        console.warn('[Playback Ghost] 埋め込みaircraft.jsonのパースに失敗しました:', err);
      }
    }

    if (!def) {
      const folderUrl = modelUrl.replace(/[^/]+$/, '');
      const defUrl = folderUrl + 'aircraft.json';
      try {
        const res = await fetch(defUrl, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status} (${defUrl})`);
        def = await res.json();
        console.log('[Playback Ghost] aircraft.json 取得成功:', defUrl);
      } catch (err) {
        console.warn('[Playback Ghost] aircraft.json の取得に失敗しました。フラップ/エアブレーキのアニメーションは無効になります:', err);
        return null;
      }
    }

    // GeoFSのAPI形式 {id, name, definition: "<base64のJSON>" } で保存されたaircraft.jsonにも対応する
    if (def && !Array.isArray(def) && !def.parts && typeof def.definition === 'string') {
      try {
        const bytes = Uint8Array.from(atob(def.definition), c => c.charCodeAt(0));
        def = JSON.parse(new TextDecoder('utf-8').decode(bytes));
      } catch (err) {
        console.warn('[Playback Ghost] aircraft.jsonのdefinition(base64)の解読に失敗しました:', err);
        return null;
      }
    } else if (def && !Array.isArray(def) && !def.parts && def.definition && typeof def.definition === 'object') {
      def = def.definition;
    }

    const root = Array.isArray(def) ? def[0] : def;
    const partsArray = root && Array.isArray(root.parts) ? root.parts : null;
    if (!partsArray) {
      console.warn('[Playback Ghost] aircraft.json内にpartsが見つかりませんでした:', def);
      return null;
    }

    const flapNodes = [];
    const airbrakeNodes = [];
    const gearNodes = [];
    const vtolNodes = [];
    const propNodes = [];
    const featherNodes = []; // エンジン排気ノズル(feather.XXX)。value:"rpm"で、rampで正規化して使う
    const hideNodes = []; // { node, channel, threshold } -- 各チャンネルの値がthreshold以上でノードを隠す
    const scaleNodes = []; // { node, axis:[x,y,z], channel, valueRamp|ratio } -- scaleアニメーション(はしごの出し入れ等)

    const CHANNEL_MAP = {
      flapsPosition: 'flap',
      airbrakesPosition: 'airbrake',
      gearPosition: 'gear',
      optionalAnimatedPartPosition: 'vtol'
    };

    // aircraft.json上はgearPositionのhide threshold(leftGear/rightGear)は0.98だが、
    // 実際に確認したところ、回転が破綻しない綺麗な見た目になるのは0.7あたりで隠したとき
    // だったため、gearチャンネルに限りこちらを優先して使う。
    const HIDE_THRESHOLD_OVERRIDE = { gear: 0.7 };

    for (const part of partsArray) {
      if (!Array.isArray(part.animations)) continue;
      const nodeName = part.node || part.name; // nodeが無ければpart名がノード名になる規則
      for (const anim of part.animations) {
        const hasRamp = Array.isArray(anim.valueRamp) && anim.valueRamp.length >= 2;
        if (anim.type === 'rotate' && anim.axis && (typeof anim.ratio === 'number' || hasRamp)) {
          // valueRamp: 値(0〜1)を等間隔に並べた角度テーブルで線形補間する方式(ratioの代わり)
          const entry = { node: nodeName, axis: anim.axis.toUpperCase(), ratio: anim.ratio, fmin: anim.fmin, fmax: anim.fmax, delay: anim.delay || 0, valueRamp: hasRamp ? anim.valueRamp : null };
          if (anim.value === 'flapsPosition' || anim.value === 'flapsValue') flapNodes.push(entry);
          if (anim.value === 'airbrakesPosition') airbrakeNodes.push(entry);
          if (anim.value === 'gearPosition') {
            gearNodes.push(Object.assign({}, entry, { isDoor: /door/i.test(nodeName) }));
          }
          if (anim.value === 'optionalAnimatedPartPosition') vtolNodes.push(entry);
          if (anim.value === 'prop') propNodes.push(entry); // リフトファン等の回転(VTOLモード中だけ回す)
          if (anim.value === 'rpm' && Array.isArray(anim.ramp) && anim.ramp.length >= 2) {
            featherNodes.push(Object.assign({}, entry, { rampLow: anim.ramp[0], rampHigh: anim.ramp[1], rampHold: anim.ramp.length >= 4 ? anim.ramp[2] : null, rampEnd: anim.ramp.length >= 4 ? anim.ramp[3] : null }));
          }
        } else if (anim.type === 'scale' && CHANNEL_MAP[anim.value] && Array.isArray(anim.axis) && anim.axis.length === 3 && part.parent !== 'cockpit') {
          scaleNodes.push({ node: nodeName, axis: anim.axis, channel: CHANNEL_MAP[anim.value], ratio: typeof anim.ratio === 'number' ? anim.ratio : 1, valueRamp: hasRamp ? anim.valueRamp : null });
        } else if (anim.type === 'hide' && CHANNEL_MAP[anim.value] && part.parent !== 'cockpit') {
          // cockpit配下(計器盤等)は外観表示に関係ないので除外
          const channel = CHANNEL_MAP[anim.value];
          const jsonThreshold = typeof anim.threshold === 'number' ? anim.threshold : 0.5;
          hideNodes.push({
            node: nodeName,
            channel,
            threshold: HIDE_THRESHOLD_OVERRIDE[channel] !== undefined ? HIDE_THRESHOLD_OVERRIDE[channel] : jsonThreshold
          });
        }
      }
    }

    const flapsSteps = typeof root.flapsSteps === 'number' && root.flapsSteps > 0 ? root.flapsSteps : 1;

    console.log('[Playback Ghost] フラップのアニメーション定義:', flapNodes, ' flapsSteps:', flapsSteps);
    console.log('[Playback Ghost] エアブレーキのアニメーション定義:', airbrakeNodes);
    console.log('[Playback Ghost] ギアのアニメーション定義:', gearNodes);
    console.log('[Playback Ghost] VTOLのアニメーション定義(vtolTakeoff指定のplaybackで適用):', vtolNodes);
    console.log('[Playback Ghost] エンジン排気ノズル(feather)のアニメーション定義:', featherNodes);
    console.log('[Playback Ghost] hide(非表示)のアニメーション定義:', hideNodes);

    if (!flapNodes.length) console.warn('[Playback Ghost] フラップのアニメーション定義(value:"flapsPosition")が見つかりませんでした。');
    if (!airbrakeNodes.length) console.warn('[Playback Ghost] エアブレーキのアニメーション定義(value:"airbrakesPosition")が見つかりませんでした。');
    if (!gearNodes.length) console.warn('[Playback Ghost] ギアのアニメーション定義(value:"gearPosition")が見つかりませんでした。');
    if (!featherNodes.length) console.warn('[Playback Ghost] 排気ノズルのアニメーション定義(value:"rpm")が見つかりませんでした。');

    return { flapNodes, airbrakeNodes, gearNodes, vtolNodes, propNodes, featherNodes, hideNodes, scaleNodes, flapsSteps };
  }

  // flapPos/airbrakePos(いずれも0〜1に正規化済み)から、ノードごとの軸別回転角度(度)を計算する。
  // 同じノード・同じ軸に複数の寄与(フラップ由来+エアブレーキ由来など)がある場合は加算する。
  function computeNodeRotationDegrees(animDefs, flapPos, airbrakePos, gearPos, rpm, vtolPos, vtolNozzleScale, vtolFanDeg) {
    const byNodeAxis = {}; // key: "node|axis" -> 度

    function addContribution(entry, value) {
      let deg;
      if (entry.valueRamp) {
        // valueの符号は向きの反転(SIGN定数)として扱い、絶対値でテーブルを引く
        const sgn = value < 0 ? -1 : 1;
        const x = Math.min(1, Math.abs(value)) * (entry.valueRamp.length - 1);
        const i0 = Math.floor(x), i1 = Math.min(entry.valueRamp.length - 1, i0 + 1);
        deg = sgn * (entry.valueRamp[i0] + (entry.valueRamp[i1] - entry.valueRamp[i0]) * (x - i0));
      } else {
        deg = value * entry.ratio;
      }
      if (typeof entry.fmin === 'number') deg = Math.max(entry.fmin, deg);
      if (typeof entry.fmax === 'number') deg = Math.min(entry.fmax, deg);
      const key = entry.node + '|' + entry.axis;
      byNodeAxis[key] = (byNodeAxis[key] || 0) + deg;
    }

    // 回転方向の符号。機体ごとにレジストリの signs で上書きできる(未指定なら共通の定数を使う)
    const sg = (key, fallback) => (animDefs.signs && typeof animDefs.signs[key] === 'number') ? animDefs.signs[key] : fallback;
    const nf = !!animDefs.nativeFrames; // 本体と同じ向き(符号補正なし)
    const flapSign = nf ? 1 : sg('flap', FLAP_ROTATION_SIGN);
    const airbrakeSign = nf ? 1 : sg('airbrake', AIRBRAKE_ROTATION_SIGN);
    const gearSign = nf ? 1 : sg('gear', GEAR_ROTATION_SIGN);
    const gearDoorSign = nf ? 1 : sg('gearDoor', GEAR_DOOR_ROTATION_SIGN);
    const featherSign = animDefs.nativeFrames ? 1 : sg('feather', FEATHER_ROTATION_SIGN);

    // applyDelay(nativeFramesを含む)の機体は、aircraft.jsonの delay をGeoFS本体と同じ結果になるよう適用する。
    //   本体: v-=delay; 0〜1に丸め; delay<0なら v+=delay; さらに ratio を 1/(1-|delay|) 倍する。
    //   → 結果は「delay>0: delayに達してから動き出して最後に全量 / delay<0: (1+delay)で先に全量」(0〜1に引き伸ばす)と同じ。
    const dl = (v, e) => {
      const d = animDefs.applyDelay ? (e.delay || 0) : 0;
      return d > 0 ? Math.min(1, Math.max(0, (v - d) / (1 - d)))
           : d < 0 ? Math.min(1, Math.max(0, v / (1 + d))) : v;
    };
    animDefs.flapNodes.forEach(e => addContribution(e, dl(flapPos, e) * flapSign));
    animDefs.airbrakeNodes.forEach(e => addContribution(e, dl(airbrakePos, e) * airbrakeSign));
    animDefs.gearNodes.forEach(e => addContribution(e, dl(gearPos, e) * (e.isDoor ? gearDoorSign : gearSign)));
    // 垂直離着陸(VTOL)モードのアニメーション(optionalAnimatedPartPosition)。
    // sample.vtol(0〜1)が与えられた時だけ動かす(tapeのct値からは動かさない)。
    // ノズル本体(VTOL_NOZZLE_NODES)だけは角度を vtolNozzleScale 倍にする(扉・リフトファン等はそのまま)。
    // vtolPosが0の時も必ず計算して(角度0を書き込んで)、扉やノズルを閉じた状態に戻す。
    // (0の時に何も書かないと、VTOLが終わった後やシーク・ループの後も、最後の開いた状態が残ってしまう)
    if (animDefs.vtolNodes) {
      const vtolSign = nf ? 1 : sg('vtol', VTOL_ROTATION_SIGN);
      // delay: 正の値=その値まで待ってから動き出す(ノズル等) / 負の値=(1+delay)で先に動き切る(扉)
      // → 扉が先に開いてからノズルが回る、というGeoFS本来の順序になる。
      const shape = (v, d) => d > 0 ? Math.min(1, Math.max(0, (v - d) / (1 - d)))
                          : d < 0 ? Math.min(1, Math.max(0, v / (1 + d))) : v;
      animDefs.vtolNodes.forEach(e => {
        const k = VTOL_NOZZLE_NODES.indexOf(e.node) >= 0 ? (vtolNozzleScale == null ? 1 : vtolNozzleScale) : 1;
        addContribution(e, shape(vtolPos, e.delay || 0) * k * vtolSign);
      });
      // リフトファン(prop連動のノード)をVTOLモード中に回す。角度は離陸処理で積算した値。
      if (animDefs.propNodes) {
        animDefs.propNodes.forEach(e => addContribution(e, vtolFanDeg || 0));
      }
    }

    // エンジン排気ノズル(feather.XXX): "rpm"をそれぞれのramp[low,high]で0〜1に正規化してから使う
    animDefs.featherNodes.forEach(e => {
      const lo = e.rampLow, hi = e.rampHigh;
      let frac = hi > lo ? Math.min(1, Math.max(0, (rpm - lo) / (hi - lo))) : 0;
      // ramp が4点 [開始, 全開, 全開の終わり, 0に戻る] の場合は、全開の終わりを過ぎたら0へ戻す(台形)
      if (e.rampEnd != null && e.rampEnd > e.rampHold && rpm > e.rampHold) {
        frac = Math.min(1, Math.max(0, 1 - (rpm - e.rampHold) / (e.rampEnd - e.rampHold)));
      }
      addContribution(e, frac * featherSign);
    });

    const byNode = {};
    for (const key in byNodeAxis) {
      const [node, axis] = key.split('|');
      if (!byNode[node]) byNode[node] = {};
      byNode[node][axis] = byNodeAxis[key];
    }
    return byNode; // { ノード名: { X: 度, Y: 度, Z: 度 }, ... }
  }

  function nodeRotationToQuaternion(rotDeg, nodeName, animDefs) {
    const Cs = window.Cesium;
    const nf = !!(animDefs && animDefs.nativeFrames);
    let q = Cs.Quaternion.clone(Cs.Quaternion.IDENTITY);
    // nativeFrames: GeoFS本体が実際に動かしているCesiumのノードを測った結果(F/A-18F)に合わせる。
    //   GeoFSのaircraft.jsonの回転(X右/Y前/Z上の右手系, 角度θ)は、モデルのノード局所では
    //   X軸→(-1,0,0)まわり, Y軸→(0,0,1)まわり, Z軸→(0,-1,0)まわりに同じ角度θで回る(ノード局所=初期回転の内側)。
    //   Cesiumのノード変換もノード局所で掛かるので、ノード初期回転による変換は要らない。
    //   ただしこの軸の対応はモデルの作り方で違う(B777は X→-X, Y→-Y, Z→-Z)ため、機体レジストリの
    //   nativeAxes で { X:[x,y,z], Y:[...], Z:[...] } を指定すると、そちらを使う。
    const na = nf && animDefs.nativeAxes;
    const axes = nf ? [
      ['X', na ? new Cs.Cartesian3(na.X[0], na.X[1], na.X[2]) : new Cs.Cartesian3(-1, 0, 0)],
      ['Y', na ? new Cs.Cartesian3(na.Y[0], na.Y[1], na.Y[2]) : new Cs.Cartesian3(0, 0, 1)],
      ['Z', na ? new Cs.Cartesian3(na.Z[0], na.Z[1], na.Z[2]) : new Cs.Cartesian3(0, -1, 0)]
    ] : [
      ['X', window.Cesium.Cartesian3.UNIT_X],
      ['Y', window.Cesium.Cartesian3.UNIT_Y],
      ['Z', window.Cesium.Cartesian3.UNIT_Z]
    ];
    for (const [axisName, axisVec] of axes) {
      if (!rotDeg[axisName]) continue;
      const qAxis = window.Cesium.Quaternion.fromAxisAngle(axisVec, toRad(rotDeg[axisName]));
      q = window.Cesium.Quaternion.multiply(q, qAxis, new window.Cesium.Quaternion());
    }
    return q;
  }

  // 操舵データ(ct配列)からノードアニメーションを適用する。
  // hideNodes定義と各チャンネルの現在値から、非表示にすべきノード名の集合を返す。
  function computeHiddenNodes(animDefs, values) {
    const hidden = new Set();
    for (const h of animDefs.hideNodes) {
      const v = values[h.channel];
      if (typeof v === 'number' && v >= h.threshold) hidden.add(h.node);
    }
    return hidden;
  }

  function applyControlAnimation(entity, sample, animDefs) {
    if (!entity || !entity.model || !sample || !sample.ct || !sample.ct.length || !animDefs) return;

    const flapRaw = sample.ct[FLAP_CT_INDEX] || 0;
    // nativeFrames: GeoFSの flapsPosition は段数そのもの(0〜flapsSteps)なので、割らずにそのまま使う
    const flapPos = animDefs.nativeFrames
      ? Math.min(animDefs.flapsSteps, Math.max(0, flapRaw))
      : Math.min(1, Math.max(0, flapRaw / animDefs.flapsSteps)) * FLAP_AMOUNT_SCALE;

    const airbrakeRaw = sample.ct[AIRBRAKE_CT_INDEX] || 0;
    const airbrakePos = Math.min(1, Math.max(0, airbrakeRaw));

    const gearRaw = sample.ct[GEAR_CT_INDEX] || 0;
    const gearPos = Math.min(1, Math.max(0, gearRaw));

    const rpm = (sample.st && sample.st[ST_RPM_INDEX] !== undefined) ? sample.st[ST_RPM_INDEX] : 0;

    const nodeRotDeg = computeNodeRotationDegrees(animDefs, flapPos, airbrakePos, gearPos, rpm, sample.vtol || 0, sample.vtolNozzleScale, (sample.vtolFan || 0) + ((sample.fan || 0) % 360));
    const hiddenNodes = computeHiddenNodes(animDefs, { flap: flapPos, airbrake: airbrakePos, gear: gearPos });

    try {
      if (!entity.model.nodeTransformations) {
        entity.model.nodeTransformations = new window.Cesium.PropertyBag();
      }
      const bag = entity.model.nodeTransformations;

      // 回転が定義されているノード + hideのみ定義されているノードの両方を処理対象にする
      const allNodeNames = new Set(Object.keys(nodeRotDeg));
      hiddenNodes.forEach(n => allNodeNames.add(n));
      // scaleアニメーション(nativeFramesの機体だけ。チャンネルvtol=sample.vtol)
      const scaleExtra = {};
      if (animDefs.nativeFrames && animDefs.scaleNodes) {
        const chVal = { flap: flapPos, airbrake: airbrakePos, gear: gearPos, vtol: sample.vtol || 0 };
        animDefs.scaleNodes.forEach(e => {
          const v = chVal[e.channel] || 0;
          let amt;
          if (e.valueRamp) {
            const x = Math.min(1, Math.max(0, v)) * (e.valueRamp.length - 1);
            const i0 = Math.floor(x), i1 = Math.min(e.valueRamp.length - 1, i0 + 1);
            amt = e.valueRamp[i0] + (e.valueRamp[i1] - e.valueRamp[i0]) * (x - i0);
          } else {
            amt = v * e.ratio;
          }
          const cur = scaleExtra[e.node] || [1, 1, 1];
          // GeoFSのZ-up軸(X右/Y前/Z上) → glTFのY-up軸: X→X, Y→Z(符号は絶対値のスケールなので無視), Z→Y
          cur[0] += e.axis[0] * amt; cur[1] += e.axis[1] * amt; cur[2] += e.axis[2] * amt;
          scaleExtra[e.node] = cur;
          allNodeNames.add(e.node);
        });
      }

      allNodeNames.forEach(nodeName => {
        const quat = nodeRotDeg[nodeName] ? nodeRotationToQuaternion(nodeRotDeg[nodeName], nodeName, animDefs) : window.Cesium.Quaternion.clone(window.Cesium.Quaternion.IDENTITY);
        const scaleValue = hiddenNodes.has(nodeName) ? 0 : 1;
        // scaleアニメーション(はしごの出し入れ等): 本体は scale = 元の大きさ + axis * 値(valueRamp)
        const sv = [scaleValue, scaleValue, scaleValue];
        if (scaleExtra[nodeName]) for (let i = 0; i < 3; i++) sv[i] = scaleValue * scaleExtra[nodeName][i];
        const trs = new window.Cesium.TranslationRotationScale(
          window.Cesium.Cartesian3.ZERO,
          quat,
          new window.Cesium.Cartesian3(sv[0], sv[1], sv[2])
        );

        // PropertyBagは addProperty() で明示的に登録しないと、代入した値が
        // (エラーも出ないまま)無視されてしまうため、初回はaddPropertyを使う。
        if (bag.hasProperty(nodeName)) {
          bag[nodeName] = trs;
        } else {
          bag.addProperty(nodeName, trs);
        }
      });

      if (!applyControlAnimation._loggedOnce && Object.keys(nodeRotDeg).length) {
        console.log('[Playback Ghost] ノードアニメーション適用中(1回だけ表示):', nodeRotDeg);
        applyControlAnimation._loggedOnce = true;
      }
    } catch (e) {
      if (!applyControlAnimation._warned) {
        console.warn('[Playback Ghost] ノードアニメーションの適用に失敗しました。',
          'モデル内のノード名がaircraft.jsonの記述と一致していない可能性があります:', e);
        applyControlAnimation._warned = true;
      }
    }
  }

  // ct配列の各インデックスが取りうる値の範囲をコンソールに表示する。
  // どのインデックスがフラップ/エアブレーキ/ギア等に対応するかを推測する手がかりになる。
  function logControlRanges(samples) {
    if (!samples.length || !samples[0].ct || !samples[0].ct.length) return;
    const len = samples[0].ct.length;
    const lines = [];
    for (let idx = 0; idx < len; idx++) {
      let min = Infinity, max = -Infinity;
      for (const s of samples) {
        const v = s.ct[idx];
        if (v === undefined) continue;
        if (v < min) min = v;
        if (v > max) max = v;
      }
      lines.push(`  ct[${idx}]: ${min.toFixed(3)} 〜 ${max.toFixed(3)}`);
    }
    console.log('[Playback Ghost] ct配列 各インデックスの値の範囲(フラップ/エアブレーキ等の推定用):\n' + lines.join('\n'));
  }

  // ct配列のうち、まだ用途が確定していない候補インデックスの値を、時刻を間引きながら
  // トレース表示する。ギアのようにゆっくり(数秒かけて)動く値は1コマごとの変化が小さく
  // 急変検出には引っかからないため、こちらの方式で推移の形を目視できるようにしている。
  function logControlTrace(samples, indices) {
    if (!samples.length || !samples[0].ct || !samples[0].ct.length) return;
    const total = samples[samples.length - 1].t;
    const stepSec = Math.max(0.5, total / 40); // だいたい40点前後に間引く

    indices.forEach(idx => {
      const points = [];
      let nextT = 0;
      for (const s of samples) {
        if (s.t >= nextT) {
          const v = s.ct[idx];
          points.push(`${s.t.toFixed(0)}s:${(v === undefined ? 0 : v).toFixed(2)}`);
          nextT += stepSec;
        }
      }
      console.log(`[Playback Ghost] ct[${idx}] の推移(時刻:値):\n  ` + points.join('  '));
    });
  }

  // =========================================================
  // 再生側: 記録データをもとにゴースト機体を3Dシーンに追加し、時間に沿って動かす
  // =========================================================
  // このモデル(f3-7.glb)ではCesiumの"roll"パラメータが見た目上ピッチ(機首上下)として
  // 表示されてしまう(=モデル側の軸規約がCesiumの想定とズレている)ことが判明したため、
  // pitchとrollを入れ替えてHeadingPitchRollを組み立てるようにしている。
  // 逆に不自然になった場合は false に戻してください。
  const SWAP_PITCH_ROLL_AXES = true;

  function buildHeadingPitchRoll(htr) {
    const heading = htr[0], pitch = htr[1], roll = htr[2];
    return SWAP_PITCH_ROLL_AXES
      ? new window.Cesium.HeadingPitchRoll(heading, roll, pitch)
      : new window.Cesium.HeadingPitchRoll(heading, pitch, roll);
  }


    // レジストリのキーから {modelUrl, animDefs} を解決する(同じキーは1回だけ取得してキャッシュ)
    const _cache = new Map();
    function load(key) {
      if (_cache.has(key)) return _cache.get(key);
      const p = (async () => {
        const entry = AIRCRAFT_REGISTRY[key];
        if (!entry) {
          console.warn('[Playback Ghost] AIRCRAFT_REGISTRY に未登録の機体キーです:', key);
          return { modelUrl: null, animDefs: null };
        }
        const modelUrl = await resolveAircraftModelUrl(entry);
        const animDefs = modelUrl ? await loadAnimationDefinitions(modelUrl, entry) : null;
        if (animDefs) animDefs.signs = entry.signs || null; // 機体ごとの回転方向の上書き
        if (animDefs) animDefs.nativeFrames = !!entry.nativeFrames; // GeoFS本体と同じ回転の掛け方で動かすか
        if (animDefs) animDefs.nativeAxes = entry.nativeAxes || null; // nativeFramesの回転軸の対応(モデルごと)
        if (animDefs) animDefs.applyDelay = !!entry.applyDelay || !!entry.nativeFrames; // aircraft.jsonのdelayを適用するか
        // 機体レジストリの fanNodes: aircraft.jsonに無い(または名前が合わない)ファン・軸のノードも一緒に回す
        if (animDefs && Array.isArray(entry.fanNodes)) {
          entry.fanNodes.forEach(n => animDefs.propNodes.push({
            node: n.node, axis: (n.axis || 'Y').toUpperCase(), ratio: typeof n.ratio === 'number' ? n.ratio : 1, delay: 0
          }));
        }
        return { modelUrl, animDefs };
      })();
      _cache.set(key, p);
      return p;
    }
    return { load, applyControlAnimation, buildHeadingPitchRoll };
  })();


  // =========================================================
  // MODULE: PlaybackModule
  //   共有クロックとゴースト機体の再生
  // =========================================================
  const PlaybackModule = (function () {
  // =========================================================
  // 複数のゴースト機体が同じ時間軸を共有するためのマスタークロック。
  // 各GhostPlayerは自前のplaybackStart/pausedAtを持たず、このクロックから
  // 経過秒数を読み取ることで、複数体の再生タイミングが完全に同期する。
  // =========================================================
  class MasterClock {
    constructor() {
      this.playing = false;
      this.playbackStart = 0;
      this.pausedAt = 0;
      this.autoPausedByGame = false; // GeoFS本体のポーズによって自動で一時停止されたかどうか
    }

    play() {
      if (this.playing) return;
      this.playing = true;
      this.playbackStart = performance.now() - this.pausedAt * 1000;
    }

    pause() {
      if (!this.playing) return;
      this.pausedAt = (performance.now() - this.playbackStart) / 1000;
      this.playing = false;
    }

    seek(t) {
      const clamped = Math.max(0, t);
      if (this.playing) {
        this.playbackStart = performance.now() - clamped * 1000;
      } else {
        this.pausedAt = clamped;
      }
    }

    getElapsed() {
      if (!this.playing) return this.pausedAt;
      return (performance.now() - this.playbackStart) / 1000;
    }
  }

  // =========================================================
  // GeoFSの地図(マップ)にゴーストの位置・機首方位を表示する。
  //   GeoFS本体のマルチプレイヤーと同じ geofs.map.updatePlayerMarker / deletePlayerMarker を使う。
  //   ゴーストは青い機体アイコンの色違い(マゼンタ寄り)にして、実際のプレイヤーと区別する。
  //   地図が開いている間だけ一定間隔で更新する(一時停止中でも位置は出る)。非表示にすると地図からも消える。
  // =========================================================
  const GHOST_MAP_ICON_KEY = 'playbackGhost';
  const MAP_MARKER_PERIOD_MS = 500;
  const mapSync = { players: new Set(), timer: null };

  function ensureGhostMapIcon() {
    const g = window.geofs;
    if (!g || !g.map || !g.map.icons || typeof g.map.updatePlayerMarker !== 'function') return false;
    if (!g.map.icons[GHOST_MAP_ICON_KEY]) {
      const base = g.map.icons.blue || { size: [30, 30], anchor: [15, 15], className: 'geofs-map-icon' };
      g.map.icons[GHOST_MAP_ICON_KEY] = Object.assign({}, base, { className: (base.className || 'geofs-map-icon') + ' geofs-ghost-map-icon' });
    }
    if (!document.getElementById('playback-ghost-map-css')) {
      const st = document.createElement('style');
      st.id = 'playback-ghost-map-css';
      st.textContent = '.geofs-ghost-map-icon { filter: hue-rotate(95deg) saturate(1.6); }';
      document.head.appendChild(st);
    }
    return true;
  }

  function mapSyncAdd(player) {
    mapSync.players.add(player);
    if (!mapSync.timer) {
      mapSync.timer = setInterval(() => {
        mapSync.players.forEach((p) => {
          try { p.updateMapMarker(); } catch (e) { /* 地図の更新失敗で再生を止めない */ }
        });
      }, MAP_MARKER_PERIOD_MS);
    }
  }

  function mapSyncRemove(player) {
    mapSync.players.delete(player);
  }

  class GhostPlayer {
    constructor(clock) {
      this.clock = clock; // 複数体で共有するMasterClock
      this.samples = null;
      this.loop = true; // 最後まで再生したら自動的に最初からループする
      this.entity = null;
      this.updateHandler = null;
      this.modelUrl = null; // 自動解決 or 手動指定された機体モデルの.glb/.gltf URL
      this.animDefs = null; // aircraft.jsonから読み取ったフラップ/エアブレーキのアニメーション定義
      this.mapInfo = null; // 地図に出すときの { id, label, aircraft }
    }

    // GeoFSの地図に出すマーカーの情報(id: マーカーの識別子, label: 表示名, aircraft: 機体名)
    setMapInfo(info) {
      this.mapInfo = info;
    }

    // 地図(GeoFSのマップ)上のゴーストの位置・機首方位・速度・高度を更新する。
    // 地図が閉じているとき(geofs.map.mapActive が false)は何もしない。
    updateMapMarker() {
      if (!this.mapInfo || !this.samples || this.samples.length < 2) return;
      const g = window.geofs;
      if (!g || !g.map || !g.map.mapActive || !ensureGhostMapIcon()) return;
      const t = this.getCurrentElapsed();
      const a = this._sampleAt(t);
      // 速度(kt): 0.5秒先との水平距離から求める。再生が止まっているときは0
      let kt = 0;
      if (this.clock.playing) {
        const b = this._sampleAt(Math.min(t + 0.5, this.getDuration()));
        const dy = (b.lla[0] - a.lla[0]) * 111320;
        const dx = (b.lla[1] - a.lla[1]) * 111320 * Math.cos(a.lla[0] * Math.PI / 180);
        kt = Math.hypot(dx, dy) / 0.5 * 1.943844;
      }
      const heading = ((a.htr[0] * 180 / Math.PI) % 360 + 360) % 360;
      g.map.updatePlayerMarker(
        this.mapInfo.id,
        [a.lla[0], a.lla[1], a.lla[2], heading],
        this.mapInfo.label,
        GHOST_MAP_ICON_KEY,
        this.mapInfo.aircraft || 'unknown',
        Math.round(kt)
      );
    }

    // 地図からゴーストのマーカーを消し、更新の対象から外す
    removeMapMarker() {
      mapSyncRemove(this);
      if (!this.mapInfo) return;
      try {
        const g = window.geofs;
        if (g && g.map && typeof g.map.deletePlayerMarker === 'function' && window.ui && window.ui.playerMarkers && window.ui.playerMarkers[this.mapInfo.id]) {
          g.map.deletePlayerMarker(this.mapInfo.id);
        }
      } catch (e) {
        console.warn('[Playback Ghost] 地図のマーカー削除に失敗しました', e);
      }
    }

    // グループ内の最長の長さ(ループ周期)を設定する。自分より短い間は最終フレームで待機する
    setLoopDuration(d) {
      this.loopDuration = d;
    }

    // 長さの近いゴースト同士で共有するクロックを後から差し替える(グループ分け用)
    setClock(clock) {
      this.clock = clock;
    }

    // クロックはplaying状態を共有しているので、そのまま委譲する
    get playing() {
      return this.clock.playing;
    }

    setAnimDefs(animDefs) {
      this.animDefs = animDefs;
    }

    setSamples(samples) {
      this.samples = samples;
      this._reset();
    }

    setModelUrl(url) {
      this.modelUrl = url;
    }

    // 再生（共有クロックを開始/継続し、自分の機体エンティティも表示・更新を開始する）
    play() {
      if (!this.samples || this.samples.length < 2) {
        alert('再生できるplaybackデータがありません。読み込みに失敗している可能性があります。');
        return;
      }
      if (!this.entity) {
        this._createEntity();
      }
      this.entity.show = true;
      if (!this.updateHandler) {
        this.updateHandler = () => this._update();
        window.geofs.api.viewer.scene.preRender.addEventListener(this.updateHandler);
      }
      mapSyncAdd(this); // 地図にも表示する
      this.clock.play(); // 複数体で共有。既に再生中なら何もしない
    }

    // 停止（共有クロックを止める。同じクロックを使う全ゴーストが一緒に止まる）
    pause() {
      this.clock.pause();
    }

    // チェックボックスによる表示/非表示の切り替え。クロック自体は共有のまま触らず、
    // 自分の表示だけをON/OFFする(他のゴーストの再生に影響しない)。
    setVisible(visible) {
      if (!visible) {
        if (this.entity) this.entity.show = false;
        this.removeMapMarker(); // 地図からも消す
        if (this.updateHandler) {
          window.geofs.api.viewer.scene.preRender.removeEventListener(this.updateHandler);
          this.updateHandler = null;
        }
      } else {
        if (!this.samples || this.samples.length < 2) return;
        if (!this.entity) this._createEntity();
        this.entity.show = true;
        if (!this.updateHandler) {
          this.updateHandler = () => this._update();
          window.geofs.api.viewer.scene.preRender.addEventListener(this.updateHandler);
        }
        mapSyncAdd(this); // 地図にも表示する
        this._renderAt(this.getCurrentElapsed()); // 現在のクロック位置に即座に合わせる
        this.updateMapMarker();
      }
    }

    _reset() {
      this.removeMapMarker();
      if (this.updateHandler) {
        window.geofs.api.viewer.scene.preRender.removeEventListener(this.updateHandler);
        this.updateHandler = null;
      }
      if (this.entity) {
        try {
          window.geofs.api.viewer.entities.remove(this.entity);
        } catch (e) {
          console.warn('ghost entity remove failed', e);
        }
        this.entity = null;
      }
    }

    _createEntity() {
      const first = this._sampleAt(this.getCurrentElapsed());
      const pos = window.Cesium.Cartesian3.fromDegrees(first.lla[1], first.lla[0], first.lla[2]);
      const orientation = window.Cesium.Transforms.headingPitchRollQuaternion(
        pos,
        AircraftModule.buildHeadingPitchRoll(first.htr)
      );

      this.entity = window.geofs.api.viewer.entities.add({
        position: pos,
        orientation: orientation,
        model: this.modelUrl ? { uri: this.modelUrl, maximumScale: 30 } : undefined,
        box: this.modelUrl ? undefined : {
          dimensions: new window.Cesium.Cartesian3(10, 28, 7),
          material: window.Cesium.Color.CYAN.withAlpha(0.85),
          outline: true,
          outlineColor: window.Cesium.Color.BLACK
        },
        path: {
          resolution: 1,
          width: 3,
          material: new window.Cesium.PolylineGlowMaterialProperty({
            glowPower: 0.2,
            color: window.Cesium.Color.CYAN
          })
        }
      });

      AircraftModule.applyControlAnimation(this.entity, first, this.animDefs);
    }

    // 共有クロックの経過秒数を、この機体の記録の長さでループさせた値を返す
    // (loop=falseの場合は最後の時刻でクランプする)。
    getCurrentElapsed() {
      const duration = this.getDuration();
      if (duration <= 0) return 0;
      const raw = this.clock.getElapsed();
      // グループ内で最も長い記録(loopDuration)を1周期としてループし、自分の記録が先に
      // 終わった場合は、最後の位置・姿勢のまま止まって他の機体の終了を待つ。
      const total = Math.max(duration, this.loopDuration || 0);
      const t = this.loop ? raw % total : Math.min(raw, total);
      return Math.min(t, duration);
    }

    // 現在の経過秒数における補間済みサンプル(ct配列を含む)を返す。UIのデバッグ表示用。
    getCurrentSample() {
      if (!this.samples || this.samples.length < 2) return null;
      return this._sampleAt(this.getCurrentElapsed());
    }

    getSamples() {
      return this.samples;
    }

    getDuration() {
      if (!this.samples || this.samples.length < 2) return 0;
      return this.samples[this.samples.length - 1].t;
    }

    // シークバー操作等で、共有クロックを任意の時刻に移動する。
    // 一時停止中でも、その場でゴースト機体の見た目を即座に更新する。
    seek(t) {
      if (!this.samples || this.samples.length < 2) return;
      this.clock.seek(t);
      if (!this.clock.playing) {
        if (!this.entity) this._createEntity();
        this._renderAt(this.getCurrentElapsed());
      }
    }

    // 時刻tにおける位置・姿勢を、記録サンプルから線形補間して求める
    _sampleAt(t) {
      const s = this.samples;
      if (t <= s[0].t) return s[0];
      if (t >= s[s.length - 1].t) return s[s.length - 1];

      let i = 0;
      while (i < s.length - 1 && s[i + 1].t < t) i++;
      const a = s[i];
      const b = s[i + 1];
      const span = b.t - a.t || 1;
      const f = (t - a.t) / span;

      const lerp = (x, y) => x + (y - x) * f;
      const lerpAngle = (x, y) => {
        let d = y - x;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        return x + d * f;
      };
      const lerpArray = (arrA, arrB) => {
        const len = Math.max(arrA.length, arrB.length);
        const out = [];
        for (let k = 0; k < len; k++) {
          const va = arrA[k] || 0;
          const vb = arrB[k] || 0;
          out.push(lerp(va, vb));
        }
        return out;
      };

      return {
        lla: [lerp(a.lla[0], b.lla[0]), lerp(a.lla[1], b.lla[1]), lerp(a.lla[2], b.lla[2])],
        htr: [lerpAngle(a.htr[0], b.htr[0]), lerp(a.htr[1], b.htr[1]), lerp(a.htr[2], b.htr[2])],
        ct: lerpArray(a.ct || [], b.ct || []),
        st: lerpArray(a.st || [], b.st || []),
        vtol: lerp(a.vtol || 0, b.vtol || 0),
        vtolNozzleScale: a.vtolNozzleScale != null ? a.vtolNozzleScale : b.vtolNozzleScale,
        vtolFan: lerp(a.vtolFan || 0, b.vtolFan || 0),
        fan: lerp(a.fan || 0, b.fan || 0)
      };
    }

    // 指定した経過秒数の見た目(位置/向き/アニメーション)をエンティティに反映する
    _renderAt(elapsed) {
      if (!this.entity) return;
      const sample = this._sampleAt(elapsed);
      const pos = window.Cesium.Cartesian3.fromDegrees(sample.lla[1], sample.lla[0], sample.lla[2]);
      const orientation = window.Cesium.Transforms.headingPitchRollQuaternion(
        pos,
        AircraftModule.buildHeadingPitchRoll(sample.htr)
      );
      this.entity.position.setValue(pos);
      this.entity.orientation.setValue(orientation);
      AircraftModule.applyControlAnimation(this.entity, sample, this.animDefs);
    }

    _update() {
      if (!this.clock.playing || !this.entity) return;
      this._renderAt(this.getCurrentElapsed());
    }
  }

    return { MasterClock, GhostPlayer };
  })();


  // =========================================================
  // MODULE: UiModule
  //   GeoFSネイティブ風パネルUI
  // =========================================================
  const UiModule = (function () {
  // =========================================================
  // UI: 再生ボタンと停止ボタンだけ
  // =========================================================
  class UI {
    constructor(players) {
      this.players = players; // [{ player: GhostPlayer, label: string, ready: bool }, ...]
      this._build();
    }

    _build() {
      // --- 下部ツールバーのトグルボタン(LiverySelector等と同じ配置規約) ---
      const button = document.createElement('button');
      button.id = 'pg-panel-button';
      button.title = 'Playback Ghost';
      button.className = 'mdl-button mdl-js-button geofs-f-standard-ui geofs-mediumScreenOnly';
      button.setAttribute('data-toggle-panel', '.pg-ghost-list');
      button.setAttribute('data-tooltip-classname', 'mdl-tooltip--top');
      button.textContent = '👻';

      const uiBottom = document.getElementsByClassName('geofs-ui-bottom')[0];
      if (uiBottom) {
        const insertPos = window.geofs.version >= 3.6 ? 4 : 3;
        uiBottom.insertBefore(button, uiBottom.children[insertPos] || null);
      } else {
        console.warn('[Playback Ghost] .geofs-ui-bottom が見つからないため、ボタンをbodyに直接追加します。');
        document.body.appendChild(button);
      }

      // --- 常時表示の予備ボタン ---
      // GeoFS純正の「replay」機能(フライトレコーダー再生)を使っている間など、
      // 下部ツールバーが隠れたり別のパネルに隠れたりする状況でも確実に開閉できるよう、
      // 同じdata-toggle-panel属性を持つボタンを画面に固定表示しておく。
      // GeoFS本体はこの属性を持つ要素へのクリックを共通で処理しているため、
      // 場所が違っても開閉の挙動は変わらない。
      const floatingButton = document.createElement('button');
      floatingButton.id = 'pg-panel-button-floating';
      floatingButton.title = 'Playback Ghost';
      floatingButton.setAttribute('data-toggle-panel', '.pg-ghost-list');
      floatingButton.textContent = '👻';
      floatingButton.style.cssText = `
        position: fixed; left: 10px; bottom: 10px; z-index: 6000;
        width: 40px; height: 40px; border-radius: 50%;
        background: rgba(0,0,0,0.75); color: #fff; border: 1px solid #555;
        font-size: 18px; cursor: pointer;
      `;
      document.body.appendChild(floatingButton);

      // --- サイドパネル本体(GeoFS純正のトグルパネルと同じクラス構成) ---
      const panel = document.createElement('div');
      panel.setAttribute('data-noblur', 'true');
      panel.className = 'geofs-list geofs-toggle-panel pg-ghost-list';
      panel.innerHTML = `
        <h3>Playback Ghost</h3>
        <div id="pg-status" style="margin: 4px 0 8px;">読み込み中...</div>

        <h6>表示するゴースト</h6>
        <ul id="pg-checkboxes" class="geofs-list geofs-visible"></ul>

        <h6>再生位置（長さが近いものは1本に統合）</h6>
        <div id="pg-seeks"></div>

        <h6>ct配列(操舵/フラップ/ギア等の生データ)</h6>
        <div id="pg-ct-debug" style="font-family: monospace; font-size:10px; line-height:1.5; white-space:pre-wrap; word-break:break-all;">-</div>
      `;

      const uiLeft = document.getElementsByClassName('geofs-ui-left')[0];
      if (uiLeft) {
        uiLeft.appendChild(panel);
      } else {
        console.warn('[Playback Ghost] .geofs-ui-left が見つからないため、パネルをbodyに直接追加します。');
        document.body.appendChild(panel);
      }

      // --- 各ゴーストの表示ON/OFFを切り替えるチェックボックス(親チェックボックスで一括切り替え) ---
      const checkboxContainer = panel.querySelector('#pg-checkboxes');

      const parentLi = document.createElement('li');
      parentLi.style.cssText = 'font-weight:bold; padding-bottom:2px;';
      parentLi.innerHTML = `<label style="display:flex; align-items:center; gap:6px; cursor:pointer;"><input type="checkbox" checked> Ghosts(すべて)</label>`;
      const checkParentInput = parentLi.querySelector('input');
      checkboxContainer.appendChild(parentLi);

      const childCheckboxes = [];
      this.players.forEach((entry, i) => {
        entry.enabled = true; // デフォルトは表示ON
        const li = document.createElement('li');
        li.style.cssText = 'padding-left:16px;';
        li.innerHTML = `<label style="display:flex; align-items:center; gap:6px; cursor:pointer;"><input type="checkbox" checked> ${entry.label}</label>`;
        const checkbox = li.querySelector('input');
        childCheckboxes.push(checkbox);
        checkbox.addEventListener('change', () => {
          entry.enabled = checkbox.checked;
          entry.player.setVisible(checkbox.checked);
          this._refreshCheckParentState(checkParentInput, childCheckboxes);
        });
        checkboxContainer.appendChild(li);
      });

      checkParentInput.addEventListener('change', () => {
        const checked = checkParentInput.checked;
        childCheckboxes.forEach((checkbox, i) => {
          checkbox.checked = checked;
          this.players[i].enabled = checked;
          this.players[i].player.setVisible(checked);
        });
      });

      this.statusEl = panel.querySelector('#pg-status');
      this.ctDebugEl = panel.querySelector('#pg-ct-debug');
      this.seeksEl = panel.querySelector('#pg-seeks');
      this.anyReady = false;
      this.seekGroups = []; // setGroups()で構築: [{ clock, members, inputEl, labelEl, userSeeking }]

      setInterval(() => this._refreshStatus(), 500);
      setInterval(() => this._refreshCtDebug(), 200);
      setInterval(() => this._refreshSeek(), 200);
    }

    // 1体分の読み込みが完了した時に呼ぶ。全員揃うまでは読み込み中の表示のまま。
    markReady(index, usingRealModel) {
      this.players[index].ready = true;
      this.players[index].usingRealModel = usingRealModel;
      this._refreshOverallReadyState();
    }

    _refreshOverallReadyState() {
      const readyCount = this.players.filter(p => p.ready).length;
      if (readyCount === 0) return;
      this.anyReady = true;
      this.statusEl.textContent = `準備完了（${readyCount}/${this.players.length}体）`;
    }

    setError(index, message) {
      this.statusEl.textContent = `[${this.players[index].label}] 読み込み失敗: ${message}`;
    }

    // 子チェックボックスの状態に合わせて親チェックボックスの見た目(チェック/indeterminate)を更新する
    _refreshCheckParentState(parentInput, childCheckboxes) {
      const checkedCount = childCheckboxes.filter(c => c.checked).length;
      if (checkedCount === 0) {
        parentInput.checked = false;
        parentInput.indeterminate = false;
      } else if (checkedCount === childCheckboxes.length) {
        parentInput.checked = true;
        parentInput.indeterminate = false;
      } else {
        parentInput.checked = false;
        parentInput.indeterminate = true;
      }
    }

    _refreshStatus() {
      if (!this.anyReady) return; // まだ読み込み中/失敗中は上書きしない
      const anyPlaying = this.players.some(({ player }) => player.playing);
      this.statusEl.textContent = anyPlaying ? '再生中' : '停止中';
      this.statusEl.style.color = anyPlaying ? '#6f6' : '#9cf';
    }

    // 再生位置の長さが近いゴーストをまとめて、グループごとに独立したシークバーを作る。
    // groups: [{ clock, members: [playerEntry, ...] }]  (memberはplayerEntriesの要素)
    setGroups(groups) {
      this.seeksEl.innerHTML = '';
      this.seekGroups = groups.map((g) => {
        const wrap = document.createElement('div');
        wrap.style.cssText = 'margin-bottom:8px;';
        const title = document.createElement('div');
        title.style.cssText = 'font-size:11px;';
        title.textContent = g.members.map(m => m.label).join(' + ');
        const input = document.createElement('input');
        input.type = 'range'; input.min = '0'; input.step = '0.1'; input.value = '0';
        input.style.cssText = 'width:100%;';
        const maxDur = Math.max(...g.members.map(m => m.player.getDuration()));
        input.max = maxDur.toFixed(1);
        const label = document.createElement('div');
        label.style.cssText = 'font-size:11px; text-align:right;';
        wrap.append(title, input, label);
        this.seeksEl.appendChild(wrap);

        const grp = { clock: g.clock, members: g.members, inputEl: input, labelEl: label, userSeeking: false };
        input.addEventListener('input', () => {
          grp.userSeeking = true;
          const t = parseFloat(input.value);
          grp.members.filter(e => e.enabled).forEach(({ player }) => player.seek(t));
          this._updateSeekLabel(grp, t);
        });
        const end = () => { grp.userSeeking = false; };
        input.addEventListener('change', end);
        input.addEventListener('mouseup', end);
        input.addEventListener('touchend', end);
        return grp;
      });
    }

    _refreshSeek() {
      this.seekGroups.forEach((grp) => {
        if (grp.userSeeking) return; // ドラッグ中は上書きしない
        const active = grp.members.filter(p => p.ready && p.enabled);
        if (!active.length) return;
        const t = Math.max(...active.map(({ player }) => player.getCurrentElapsed()));
        grp.inputEl.value = t.toFixed(1);
        this._updateSeekLabel(grp, t);
      });
    }

    _updateSeekLabel(grp, t) {
      const active = grp.members.filter(p => p.ready && p.enabled);
      const maxDuration = active.length ? Math.max(...active.map(({ player }) => player.getDuration())) : 0;
      grp.labelEl.textContent = `${t.toFixed(1)}s / ${maxDuration.toFixed(1)}s`;
    }

    _refreshCtDebug() {
      const blocks = this.players.map(({ player, label, enabled }) => {
        if (!enabled) return `[${label}] (非表示)`;
        const sample = player.getCurrentSample();
        if (!sample || !sample.ct || !sample.ct.length) return `[${label}] (データ無し)`;
        const parts = sample.ct.map((v, i) => `${i}:${(v === undefined ? 0 : v).toFixed(2)}`);
        return `[${label}] ${player.getCurrentElapsed().toFixed(1)}s  ` + parts.join(' ');
      });
      this.ctDebugEl.textContent = blocks.join('\n');
    }
  }

    return { UI };
  })();


  // =========================================================
  // MODULE: GameModule
  //   GeoFS本体との連携(起動待ち・一時停止同期)
  // =========================================================
  const GameModule = (function () {
  // =========================================================
  // 起動
  // =========================================================
  function waitForGeoFS(cb) {
    const check = () => {
      if (window.geofs && window.geofs.aircraft && window.geofs.aircraft.instance && window.geofs.api && window.Cesium) {
        cb();
      } else {
        setTimeout(check, 1000);
      }
    };
    check();
  }

  // GeoFS本体(自分が操作する機体側)がポーズされているかどうかを判定する。
  // 正確なプロパティ名は非公開のため、いくつかの候補を順番に試す。
  // どれも見つからない場合はfalse(=ポーズされていない扱い)を返す。
  function isGamePaused() {
    const g = window.geofs;
    if (!g) return false;
    if (typeof g.pause === 'boolean') return g.pause;
    if (typeof g.paused === 'boolean') return g.paused;
    if (g.api && g.api.viewer && g.api.viewer.clock && typeof g.api.viewer.clock.shouldAnimate === 'boolean') {
      return g.api.viewer.clock.shouldAnimate === false;
    }
    return false;
  }

  // GeoFS本体のポーズ状態を毎フレーム監視し、ポーズされたらゴースト再生を自動で一時停止、
  // ポーズが解除されたら(こちら側が自動で止めた場合のみ)自動で再開する。
  // ユーザー自身が「⏸ 停止」ボタンで手動停止した場合は、ゲーム側のポーズ解除で
  // 勝手に再開しないよう区別している。
  // =========================================================

  function watchGamePause(clockOrClocks) {
    const clocks = Array.isArray(clockOrClocks) ? clockOrClocks : [clockOrClocks];
    let wasPaused = false;
    let loggedDetection = false;

    window.geofs.api.viewer.scene.preRender.addEventListener(() => {
      const paused = isGamePaused();

      if (!loggedDetection) {
        console.log('[Playback Ghost] ゲームのポーズ検知を開始しました(現在:', paused ? 'ポーズ中' : '非ポーズ', ')');
        loggedDetection = true;
      }

      if (paused && !wasPaused) {
        if (clocks.some(c => c.playing)) {
          clocks.forEach(c => { if (c.playing) { c.pause(); c.autoPausedByGame = true; } });
          console.log('[Playback Ghost] GeoFS本体がポーズされたため、ゴースト再生を自動で一時停止しました。');
        }
      } else if (!paused && wasPaused) {
        if (clocks.some(c => c.autoPausedByGame)) {
          clocks.forEach(c => { if (c.autoPausedByGame) { c.autoPausedByGame = false; c.play(); } });
          console.log('[Playback Ghost] GeoFS本体のポーズが解除されたため、ゴースト再生を自動で再開しました。');
        }
      }
      wasPaused = paused;
    });
  }

    return { waitForGeoFS, isGamePaused, watchGamePause };
  })();


  // =========================================================
  // 起動: PLAYBACK_REGISTRY の各エントリをゴーストとして生成・読み込み
  // =========================================================
  GameModule.waitForGeoFS(async () => {
    const placeholderClock = new PlaybackModule.MasterClock(); // 読み込み完了までの仮クロック(後でグループ別に差し替え)
    const playerEntries = PLAYBACK_REGISTRY.map((cfg) => ({
      player: new PlaybackModule.GhostPlayer(placeholderClock),
      label: cfg.label || decodeURIComponent(cfg.url.split('?')[0].split('/').pop()), // 未指定ならURLのファイル名
      syncGroup: cfg.syncGroup || null,
      fillGapsFrom: cfg.fillGapsFrom || null,
      vtolTakeoff: cfg.vtolTakeoff || null,
      engineFan: (AIRCRAFT_REGISTRY[cfg.aircraft] || {}).engineFan || null,
      collapseGaps: cfg.collapseGaps !== false, // 既定で記録の途切れ(空白)を詰める。詰めたくない時だけ collapseGaps: false
      ready: false
    }));
    const ui = new UiModule.UI(playerEntries);

    await Promise.all(PLAYBACK_REGISTRY.map(async (cfg, i) => {
      const entry = playerEntries[i];
      try {
        const [res, aircraft] = await Promise.all([
          fetch(cfg.url, { cache: 'no-store' }),
          AircraftModule.load(cfg.aircraft)
        ]);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const samples = TapeModule.parseSamples(await res.json());
        entry.player.setSamples(samples);
        entry.player.setMapInfo({
          id: 'playback-ghost-' + i,
          label: '[Ghost] ' + entry.label,
          aircraft: (AIRCRAFT_REGISTRY[cfg.aircraft] || {}).displayName || cfg.aircraft
        });
        console.log(`[GeoFS Playback Ghost] [${entry.label}] ready.`, samples.length, 'samples');

        if (aircraft.modelUrl) {
          entry.player.setModelUrl(aircraft.modelUrl);
          if (aircraft.animDefs) entry.player.setAnimDefs(aircraft.animDefs);
        } else {
          console.warn(`[Playback Ghost] [${entry.label}] 機体モデルの解決に失敗したため、簡易ボックス表示にフォールバックします。`);
        }
        ui.markReady(i, !!aircraft.modelUrl);
      } catch (err) {
        ui.setError(i, err.message);
        console.error(`[GeoFS Playback Ghost] [${entry.label}] load failed`, err);
      }
    }));

    // 時間の詰め: collapseGaps が true のplaybackは、記録の途切れ(ポーズ)区間を再生時間から取り除く。
    // (fillGapsFromの参照になる場合もあるため、補完より前に行う)
    playerEntries.filter(e => e.ready && e.collapseGaps).forEach((e) => {
      const removed = TapeModule.collapseGaps(e.player.getSamples());
      console.log(`[Playback Ghost] [${e.label}] 途切れ区間を詰めました(合計 ${removed.toFixed(1)}s 短縮)。`);
    });

    // 離陸の間だけVTOLモードをオンにする(vtolTakeoff指定のplayback)
    playerEntries.filter(e => e.ready && e.vtolTakeoff).forEach((e) => {
      const n = TapeModule.markTakeoffVtol(e.player.getSamples(), e.vtolTakeoff);
      console.log(`[Playback Ghost] [${e.label}] 離陸 ${n} 回にVTOLモードを設定しました。`, e.vtolTakeoff);
    });

    // エンジンファンを回転数に合わせて回す(機体レジストリに engineFan がある機体)
    playerEntries.filter(e => e.ready && e.engineFan).forEach((e) => {
      TapeModule.markEngineFan(e.player.getSamples(), e.engineFan);
    });

    // 欠損の補完: fillGapsFrom で指定された別playbackの速度・高度で、飛行中のギャップを埋める。
    // (長さ・グループ分けより前に行う。サンプルが増えるだけで最終時刻は変わらない)
    playerEntries.filter(e => e.ready && e.fillGapsFrom).forEach((e) => {
      const ref = playerEntries.find(r => r.ready && r.label === e.fillGapsFrom);
      if (!ref) { console.warn(`[Playback Ghost] [${e.label}] 補完元 ${e.fillGapsFrom} が見つからないか未読込です。`); return; }
      const n = TapeModule.fillGapsFromReference(e.player.getSamples(), ref.player.getSamples());
      console.log(`[Playback Ghost] [${e.label}] ${ref.label}の速度・高度で ${n} か所のギャップを補完しました。`);
    });

    // 再生時間(playbackの長さ)が近いゴースト同士を同じグループにまとめる。
    // 同じグループは1つのクロック(=1本のシークバー)を共有し、長さが離れているものは
    // 別クロック(別のシークバー)にして、互いのシークが影響しないようにする。
    //   許容差: グループ内の最長の長さに対する DURATION_GROUP_TOLERANCE の割合以内
    const DURATION_GROUP_TOLERANCE = 0.1;
    const readyEntries = playerEntries.filter(e => e.ready)
      .sort((a, b) => b.player.getDuration() - a.player.getDuration());
    const groups = [];
    readyEntries.forEach((e) => {
      const d = e.player.getDuration();
      // syncGroupが同じものは長さに関係なく必ず同じグループ(同じシークバー・同じ周期)にする
      const g = groups.find(gr => e.syncGroup
        ? gr.syncGroup === e.syncGroup
        : (!gr.syncGroup && d >= gr.maxDuration * (1 - DURATION_GROUP_TOLERANCE)));
      if (g) g.members.push(e);
      else groups.push({ maxDuration: d, syncGroup: e.syncGroup, members: [e], clock: new PlaybackModule.MasterClock() });
    });
    groups.forEach(g => g.members.forEach(e => { e.player.setClock(g.clock); e.player.setLoopDuration(g.maxDuration); }));
    console.log('[Playback Ghost] シークバーのグループ:', groups.map(g => g.members.map(m => m.label + '(' + m.player.getDuration().toFixed(0) + 's)')));
    ui.setGroups(groups);
    GameModule.watchGamePause(groups.map(g => g.clock));

    // 各グループのクロックで同時に自動再生を開始する(各ゴーストは終端で先頭に戻りループ)
    readyEntries.forEach(e => e.player.play());
    ui._refreshStatus();
  });
})();
