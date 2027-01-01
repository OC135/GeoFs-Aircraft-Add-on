// ==UserScript==
// @name         GeoFS Extra Vehicles Add-on Loader
// @version      5.3
// @description  aircraft.json の raw URL・名前・機体ID・カテゴリを1行書くだけで、GeoFS Extra Vehicles の一覧に機体を追加する。導入者同士ならマルチプレイでも機体モデルとギアの出入りが見える（ギアドアは常時表示）。aircraft.json に multiplayerSync がある機体は、レーダーやランチャーの動きも見える
// @match        https://geo-fs.com/geofs.php*
// @match        https://*.geo-fs.com/geofs.php*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=geo-fs.com
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    /* ------------------------------------------------------------------ *
     *  ★ ここに機体を追加する（1行 = 1機体）
     *  書式:  ["表示名", "aircraft.json の raw URL", "機体ID", (任意)"マルチ用モデルURL", (任意)"マルチ用軽量モデルURL", (任意)"カテゴリ名"],
     *  ・機体IDは機体ごとに必ず別の値にする（GeoFS既存機体のIDとも重複禁止）
     *  ・カテゴリ名を省略すると "Aircraft" に入ります（例: "Ground Vehicles"）
     *  ・マルチプレイで見せたい相手も、このアドオンと同じ一覧を入れる必要があります
     *  ・マルチ用モデルを省略すると、aircraft.json の root パーツのモデルを使います
     *  ・行頭に // を付けるとその機体は無効になります
     * ------------------------------------------------------------------ */
    const AIRCRAFT_LIST = [
        ["Boeing RC-135U Combat Sent", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/rc135uaircraft.json", "9101"],
        ["Boeing RC-135W Rivet Joint", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/rc135waircraft.json", "9102"],
        ["Boeing E-3G Sentry", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/e3gaircraft.json", "9103"],
        ["Boeing E-8C Joint-STARS", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/e8caircraft.json", "9104"],
        ["Boeing KC-135E Stratotanker", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/kc135eaircraft.json", "9105"],
        ["Boeing KC-46A Pegasus", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/kc46aircraft.json", "9106"],
        ["Boeing KC-767", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/kc767aircraft.json", "9107"],
        ["Kawasaki C-1", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/c1aircraft.json", "9108"],
        ["NAMC YS-11A", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/ys11aaircraft.json", "9109"],
        ["Fuji UH-1J", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/uh1jaircraft.json", "9123"],
        ["HMV", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/hmvaircraft.json", "9117", "", "", "Ground Vehicles"],
        ["HMV Cargo Bed", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/hmvcvaircraft.json", "9118", "", "", "Ground Vehicles"],
        ["HMV Open Top", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/hmvotaircraft.json", "9119", "", "", "Ground Vehicles"],
        ["3 1/2t Track", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/312ttrackaircraft.json", "9120", "", "", "Ground Vehicles"],
        ["SAM Car", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/shortsamcaraircraft.json", "9121", "", "", "Ground Vehicles"],
        ["Type11 Radar Track", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/type11radaraircraft.json", "9122", "", "", "Ground Vehicles"],
        ["Heavy Wheeled Recovery Vehicle", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/recoveryntaircraft.json", "9124", "", "", "Ground Vehicles"],
        ["SAM Track", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/type11launcheraircraft.json", "9125", "", "", "Ground Vehicles"],
        ["Type19 WSPH", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/type19aircraft.json", "9126", "", "", "Ground Vehicles"],
        ["Wagon Car", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/wagonaircraft.json", "9127", "", "", "Ground Vehicles"],
        // ["機体名", "https://raw.githubusercontent.com/ユーザー/リポジトリ/refs/heads/main/aircraft.json", "0000"],
    ];

    // Extra Vehicles のパネルを待つ最大時間(ms)。超えたら専用ボタンにフォールバック
    const EXTRAS_WAIT_MS = 30000;

    // カテゴリ名を省略した機体が入る欄
    const DEFAULT_CATEGORY = "Aircraft";

    /* ------------------------------------------------------------------ */

    const log = (...a) => console.log("[GeoFS AddOn Loader]", ...a);
    const notify = (msg) => {
        try { ui.notification.show(msg); } catch (e) { log(msg); }
    };

    const ADDON_ICON = "https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/addon.png";

    async function exists(url) {
        try {
            const r = await fetch(url, { method: "HEAD" });
            return r.ok;
        } catch (e) {
            return false;
        }
    }

    const baseOf = (url) => url.substring(0, url.lastIndexOf("/") + 1);
    const absUrl = (u, base) => (/^https?:/.test(u) ? u : base + u);

    async function fetchDefinition(url) {
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) throw new Error("aircraft.json を取得できません (" + res.status + ")");
        let def = JSON.parse(await res.text());
        if (!Array.isArray(def)) def = [def];
        return def;
    }

    /* ------------------------------------------------------------------ *
     *  モデルURLの正規化 + 存在しないモデルの除去
     * ------------------------------------------------------------------ */
    async function sanitizeModels(def, base) {
        const ac = def[0];
        const removed = new Set();
        const cache = {};
        const check = async (rel) => {
            if (!(rel in cache)) cache[rel] = await exists(base + rel);
            return cache[rel];
        };

        const kept = [];
        for (const p of ac.parts || []) {
            if (p.parent && removed.has(p.parent)) { removed.add(p.name); continue; }

            if (typeof p.model === "string" && p.model) {
                if (p.model.startsWith(base)) p.model = p.model.substring(base.length);

                const isRelative = !/^https?:/.test(p.model);
                if (isRelative && p.type !== "root" && !(await check(p.model))) {
                    log("モデルが見つからないため除外:", p.model, "(part: " + p.name + ")");
                    delete p.model;
                    removed.add(p.name);
                }
            }
            kept.push(p);
        }
        ac.parts = kept;
    }

    /* ------------------------------------------------------------------ *
     *  マルチプレイ用モデルのURL (高画質, 軽量) を決める（絶対URL）
     *  ※ 同じフォルダの "multiplayer.glb" は使わない（複数機体で共有されるため）
     * ------------------------------------------------------------------ */
    function getMultiplayerUrls(def, base, mpModel, mpLowModel) {
        let main = mpModel ? absUrl(mpModel, base) : "";
        if (!main) {
            const rootPart = (def[0].parts || []).find(p => p.name === "root" || p.type === "root");
            const rootModel = rootPart && rootPart.model ? rootPart.model : "";
            if (rootModel) main = absUrl(rootModel, base);
        }
        if (!main) return null;
        const low = mpLowModel ? absUrl(mpLowModel, base) : main;
        return [main, low];
    }

    /* ------------------------------------------------------------------ *
     *  着陸装置のノード名を aircraft.json から自動収集
     *  （animations の value が "gearPosition" のパーツの node）
     *  ドア類は表示切替の対象から除外し、常に表示したままにする
     * ------------------------------------------------------------------ */
    function collectGearNodes(def) {
        const nodes = new Set(["gear"]);   // GeoFS標準の名前も含める
        for (const p of (def[0].parts || [])) {
            if (!p.node) continue;
            // 名前に "door" を含むパーツ（leftDoor, rightNoseDoor など）は除外
            if (/door/i.test(p.node) || /door/i.test(p.name || "")) continue;
            const usesGear = (p.animations || []).some(a => {
                const v = Array.isArray(a.value) ? a.value : [a.value];
                return v.includes("gearPosition");
            });
            if (usesGear) nodes.add(p.node);
        }
        return Array.from(nodes);
    }

    /* ------------------------------------------------------------------ *
     *  マルチプレイ: geofs.aircraftList にGeoFSが期待する形式で登録する
     *  multiplayer.loadModels は  path + multiplayerFiles.split(",")[0/1]  を読み込む
     *  → path は "" 、multiplayerFiles は「絶対URL,絶対URL」の文字列
     * ------------------------------------------------------------------ */
    const mpRecords = {};   // id -> レコード（geofs.aircraftList が作り直された時の再登録用）

    function putRecord(id) {
        const rec = mpRecords[id];
        if (!rec || !window.geofs) return;
        if (!geofs.aircraftList) geofs.aircraftList = {};
        const existing = geofs.aircraftList[id];
        if (existing && !existing.__addon) {
            if (!rec.__warned) {
                rec.__warned = true;
                log("警告: 機体ID " + id + " は GeoFS の既存機体 (" + existing.name + ") と重複しています。別のIDにしてください");
            }
            return;
        }
        if (!existing) geofs.aircraftList[id] = rec;
    }

    async function registerForMultiplayer(name, url, id, mpModel, mpLowModel) {
        try {
            const def = await fetchDefinition(url);
            const base = baseOf(url);
            const urls = getMultiplayerUrls(def, base, mpModel, mpLowModel);
            if (!urls) { log("マルチ用モデルが決まりません:", name); return; }
            mpRecords[id] = {
                id: id,
                name: name,
                path: "",                         // URLはすべて絶対指定
                multiplayerFiles: urls.join(","), // カンマ区切りの文字列（配列は不可）
                isPremium: false,
                community: false,
                gearNodes: collectGearNodes(def), // ギア出し入れで表示切替するノード（ドア除く）
                sync: collectSync(def),           // レーダー・ランチャーなどの動きの同期（無い機体は null）
                __addon: true
            };
            putRecord(id);
            log("マルチ用に登録:", id, name, urls);
        } catch (e) {
            log("マルチ用登録に失敗:", name, e);
        }
    }

    /* ------------------------------------------------------------------ *
     *  他プレイヤーの機体: ギアが出ているときだけギアのノードを表示する
     * ------------------------------------------------------------------ */
    let gearHookInstalled = false;

    function applyGear(u) {
        const rec = mpRecords[u.aircraft];
        if (!rec || !rec.gearNodes || !u.model || !u.lastUpdate || !u.lastUpdate.st) return;

        const down = !!u.lastUpdate.st.gr;
        // モデル(LOD)が入れ替わった時、またはギアの状態が変わった時だけ適用する
        if (u.__gearModel === u.model && u.__gearState === down) return;

        let ok = false;
        for (const n of rec.gearNodes) {
            if (u.model.setNodeVisibilityByName(n, down)) ok = true;
        }
        // 読み込み前で適用できなかった場合は、次の更新でやり直す
        if (ok) { u.__gearModel = u.model; u.__gearState = down; }
    }

    function installGearHook() {
        if (gearHookInstalled || !window.multiplayer || !multiplayer.User) return;
        gearHookInstalled = true;
        const orig = multiplayer.User.prototype.update;
        multiplayer.User.prototype.update = function () {
            const r = orig.apply(this, arguments);
            try { applyGear(this); } catch (e) { /* 描画を止めないため無視 */ }
            return r;
        };
        log("着陸装置の表示切り替えフックを設置");
    }

    /* ------------------------------------------------------------------ *
     *  マルチプレイ: レーダー・ランチャーなどの動きを同期する
     *  aircraft.json に次の1行がある機体だけが対象
     *    "multiplayerSync": {"values": ["値の名前", ...], "wrap": ["回り続ける角度の値の名前", ...]}
     *  ・送る側: 自機の値を、位置と一緒に送るデータ (st) に axv として足す
     *  ・見る側: 同じ aircraft.json の animations を使い、相手のモデルのノードを動かす
     *  ・送る側も見る側も、このアドオン (5.3以降) が必要
     * ------------------------------------------------------------------ */
    const SYNC_DELAY_MS = 900;    // 受信の間隔を滑らかにつなぐための遅れ
    let syncHookInstalled = false;

    function collectSync(def) {
        const ac = def[0], conf = ac.multiplayerSync;
        if (!conf || !Array.isArray(conf.values) || !conf.values.length) return null;
        const root = (ac.parts || []).find(p => p.name === "root" || p.type === "root") || {};
        const parts = [];
        for (const p of (ac.parts || [])) {
            if (!p.node) continue;
            const anims = (p.animations || []).filter(a => conf.values.includes(a.value) && /^(rotate|translate|show)$/.test(a.type));
            if (anims.length) parts.push({ node: p.node, anims: anims });
        }
        return {
            values: conf.values,
            wrap: conf.values.map(n => (conf.wrap || []).includes(n)),
            zup: !!(root.forceZup || (root.gltf2model && root.gltf2model.forceZup)),
            parts: parts
        };
    }

    // 送る側: 自機の今の値
    function ownSyncValues() {
        const inst = geofs.aircraft && geofs.aircraft.instance;
        const conf = inst && inst.definition && inst.definition.multiplayerSync;
        if (!conf || !Array.isArray(conf.values)) return null;
        return conf.values.map(n => {
            const v = Number(geofs.animation.values[n]);
            return isFinite(v) ? Number(v.toFixed(Math.abs(v) < 2 ? 3 : 1)) : 0;
        });
    }

    // 見る側: 届いた値をためる
    function pushSyncSample(u, e) {
        const rec = mpRecords[u.aircraft], sync = rec && rec.sync, a = e && e.st && e.st.axv;
        if (!sync || !Array.isArray(a) || a.length !== sync.values.length) return;
        if (!a.every(v => typeof v === "number" && isFinite(v) && Math.abs(v) < 1e6) || !isFinite(e.ti)) return;
        let b = u.__sync;
        if (!b || b.id !== u.aircraft) b = u.__sync = { id: u.aircraft, s: [], at: 0, clk: null, now: 0, model: null };
        const last = b.s[b.s.length - 1];
        if (last && e.ti <= last.t) {
            if (last.t - e.ti < 10000) return;    // 同じ物・古い物は捨てる
            b.s.length = 0; b.clk = null;
        }
        const v = a.slice(), l = b.s[b.s.length - 1], l2 = b.s[b.s.length - 2];
        if (l) for (let i = 0; i < v.length; i++) {
            if (!sync.wrap[i]) continue;
            // 360度をまたぐ時は、それまでの回り方に一番近い向きへつなぐ
            const want = l2 ? (l.v[i] - l2.v[i]) / (l.t - l2.t) * Math.min(e.ti - l.t, 4000) : 0;
            const d = v[i] - l.v[i];
            v[i] = l.v[i] + d + 360 * Math.round((want - d) / 360);
        }
        b.s.push({ t: e.ti, v: v });
        if (b.s.length > 6) b.s.shift();
        b.at = Date.now();
    }

    // 見る側: 今表示する値 (届いた値の間をつなぐ)
    function syncValuesNow(b, sync) {
        const now = Date.now(), s = b.s, n = s.length, last = s[n - 1];
        const dt = Math.min(now - (b.now || now), 500); b.now = now;
        const want = last.t + (now - b.at) - SYNC_DELAY_MS;
        if (b.clk === null || Math.abs(want - b.clk) > 3000) b.clk = want;
        else { b.clk += dt; b.clk += (want - b.clk) * Math.min(1, dt / 1500); }
        const t = b.clk;
        if (n === 1 || t <= s[0].t) return s[0].v;
        if (t >= last.t) {
            const p = s[n - 2], k = Math.min(t - last.t, 1500) / (last.t - p.t);
            return last.v.map((v, i) => sync.wrap[i] ? v + (v - p.v[i]) * k : v);    // 回り続ける物だけ少し先まで進める
        }
        let i = n - 2;
        while (i > 0 && s[i].t > t) i--;
        const k = (t - s[i].t) / (s[i + 1].t - s[i].t);
        return s[i].v.map((v, j) => v + (s[i + 1].v[j] - v) * k);
    }

    // 見る側: 相手のモデルのノードを動かす (計算の順番は GeoFS の自機と同じ)
    function applySync(u) {
        const rec = mpRecords[u.aircraft], sync = rec && rec.sync, b = u.__sync, m = u.model;
        if (!sync || !b || b.id !== u.aircraft || !b.s.length || !m || !m.getNode) return;
        const val = syncValuesNow(b, sync);
        if (b.model === m && b.shown && val.every((v, i) => Math.abs(v - b.shown[i]) < 0.0005)) return;
        let ok = false;
        for (const p of sync.parts) {
            const node = m.getNode(p.node);
            if (!node) continue;
            ok = true;
            let R = M33.identity(), P = [0, 0, 0], moved = false;
            for (const a of p.anims) {
                let v = val[sync.values.indexOf(a.value)];
                if (a.gt !== undefined) v = v > a.gt ? 1 : 0;
                if (a.lt !== undefined) v = v < a.lt ? 1 : 0;
                v = v * (a.ratio || 1) + (a.offset || 0);
                if (a.fmin !== undefined && v < a.fmin) v = a.fmin;
                if (a.fmax !== undefined && v > a.fmax) v = a.fmax;
                if (a.type === "show") { node.show = v > 0; continue; }
                moved = true;
                if (a.type === "rotate") R = M33[(a.frame === "parent" ? "rotationParentFrame" : "rotation") + a.axis](R, v * Math.PI / 180);
                else {
                    const x = Array.isArray(a.axis) ? a.axis : [a.axis === "X" ? 1 : 0, a.axis === "Y" ? 1 : 0, a.axis === "Z" ? 1 : 0];
                    P = [P[0] + x[0] * v, P[1] + x[1] * v, P[2] + x[2] * v];
                }
            }
            if (moved) geofs.api.setNodeRotationTranslationScale(node, R, P, [1, 1, 1], sync.zup);
        }
        if (ok) { b.model = m; b.shown = val; }    // モデルの読み込み前なら次の回にやり直す
    }

    function installSyncHook() {
        if (syncHookInstalled || !window.multiplayer || !multiplayer.User || !geofs.ajax || !geofs.ajax.post) return;
        syncHookInstalled = true;
        const post = geofs.ajax.post;
        geofs.ajax.post = function (url, data) {
            try {
                if (typeof url === "string" && url.indexOf("/update") >= 0 && data && data.st && data.co) {
                    const v = ownSyncValues();
                    if (v) data.st.axv = v;
                }
            } catch (e) { /* 送信を止めないため無視 */ }
            return post.apply(this, arguments);
        };
        const userUpdate = multiplayer.User.prototype.update;
        multiplayer.User.prototype.update = function (e, fromMap) {
            const r = userUpdate.apply(this, arguments);
            try { if (!fromMap) pushSyncSample(this, e); } catch (x) { /* 描画を止めないため無視 */ }
            return r;
        };
        const mpUpdate = multiplayer.update;
        multiplayer.update = function () {
            const r = mpUpdate.apply(this, arguments);
            for (const k in multiplayer.visibleUsers) {
                try { applySync(multiplayer.visibleUsers[k]); } catch (e) { /* 描画を止めないため無視 */ }
            }
            return r;
        };
        log("レーダー・ランチャーの同期フックを設置");
    }

    function registerAll() {
        installGearHook();
        installSyncHook();
        for (const [name, url, id, mpModel, mpLowModel] of AIRCRAFT_LIST) {
            registerForMultiplayer(name, url, id, mpModel, mpLowModel);
        }
        // 一覧が作り直されても消えないよう、定期的に確認して入れ直す
        setInterval(() => { for (const id of Object.keys(mpRecords)) putRecord(id); }, 5000);
    }

    /* ------------------------------------------------------------------ *
     *  機体の読み込み（自機）
     * ------------------------------------------------------------------ */
    async function loadAircraft(name, url, id, mpModel, mpLowModel) {
        try {
            notify("Loading " + name + "...");

            let def;
            try { def = await fetchDefinition(url); }
            catch (e) { notify(name + ": " + e.message); return; }

            const base = baseOf(url);
            await sanitizeModels(def, base);

            const urls = getMultiplayerUrls(def, base, mpModel, mpLowModel) || [];
            const record = {
                id: "custom_" + Date.now(),
                name: name,
                fullPath: base,
                isPremium: false,
                isCommunity: false,
                definition: btoa(unescape(encodeURIComponent(JSON.stringify(def)))),
                multiplayerFiles: urls
            };

            const inst = geofs.aircraft.instance;
            const parsed = inst.parseRecord(JSON.stringify(record));
            if (!parsed) { notify(name + ": 定義の解析に失敗しました"); return; }

            inst.unloadAircraft();
            record.id = id;          // 機体ごとの固有ID（マルチプレイで他の人に送られる）
            inst.id = id;
            inst.fullPath = record.fullPath;
            inst.aircraftRecord = record;
            inst.init(parsed, inst.getCurrentCoordinates());
            log("loaded:", name, "(ID " + id + ")");
        } catch (e) {
            console.error("[GeoFS AddOn Loader] load error", e);
            notify(name + ": 読み込みエラー (コンソール参照)");
        }
    }

    /* ------------------------------------------------------------------ *
     *  UI 1: Extra Vehicles パネルへ追加
     * ------------------------------------------------------------------ */
    function createEntry(name, url, id, mpModel, mpLowModel) {
        // data-url は付けない（Extra Vehicles が li[data-url] を独自にDLしようとして壊れるため）
        const li = document.createElement("li");
        li.setAttribute("data-addon-entry", "1");
        li.setAttribute("data-addon-name", name);
        li.setAttribute("data-addon-json", url);
        li.setAttribute("data-addon-id", id);
        if (mpModel) li.setAttribute("data-addon-mp", mpModel);
        if (mpLowModel) li.setAttribute("data-addon-mplow", mpLowModel);
        const span = document.createElement("span");
        span.appendChild(document.createTextNode(name));
        const icon = document.createElement("img");
        icon.src = ADDON_ICON;
        icon.style.cssText = "width:20px;height:20px;margin-left:8px;";
        span.appendChild(icon);
        li.appendChild(span);
        return li;
    }

    function categoryTitle(li) {
        return li.firstChild && li.firstChild.nodeType === 3 ? li.firstChild.textContent.trim() : "";
    }

    const normTitle = (s) => (s || "").toLowerCase().replace(/\s+/g, "");

    // 指定カテゴリの <ul> を返す。Extra Vehicles 側に無ければ自前のカテゴリを作る
    function findSublist(panel, title) {
        const cats = Array.from(panel.querySelectorAll(":scope > li.geofs-list-collapsible-item"));
        const about = cats.find(li => categoryTitle(li) === "About");
        const real = cats.filter(li => !li.hasAttribute("data-addon-category"));
        const t = normTitle(title);

        // 完全一致 → 部分一致（"Ground" と "Ground Vehicles" の違いを吸収）の順に探す
        const cat = real.find(li => normTitle(categoryTitle(li)) === t)
            || real.find(li => {
                const c = normTitle(categoryTitle(li));
                return c && (c.includes(t) || t.includes(c));
            });
        if (cat) return cat.querySelector("ul.geofs-collapsible");

        // まだ読み込み中（"About" がまだ無い）なら次の機会に回す
        if (!about) return null;

        let own = cats.find(li => li.getAttribute("data-addon-category") === title);
        if (!own) {
            own = document.createElement("li");
            own.className = "geofs-list-collapsible-item";
            own.setAttribute("data-addon-category", title);
            own.appendChild(document.createTextNode(title === DEFAULT_CATEGORY ? "Add-on Aircraft" : title));
            const sub = document.createElement("ul");
            sub.className = "geofs-collapsible";
            own.appendChild(sub);
            panel.insertBefore(own, about);
        }
        return own.querySelector("ul.geofs-collapsible");
    }

    function ensureEntriesInExtras() {
        const panel = document.querySelector(".geofs-extras-list");
        if (!panel) return false;

        const cats = Array.from(panel.querySelectorAll(":scope > li.geofs-list-collapsible-item"));
        const loading = !cats.some(li => categoryTitle(li) === DEFAULT_CATEGORY || categoryTitle(li) === "About");
        if (loading) return false;

        for (const [name, url, id, mpModel, mpLowModel, category] of AIRCRAFT_LIST) {
            const already = Array.from(panel.querySelectorAll("[data-addon-entry]"))
                .some(e => e.getAttribute("data-addon-json") === url);
            if (already) continue;

            const sublist = findSublist(panel, category || DEFAULT_CATEGORY);
            if (!sublist) continue;

            const entry = createEntry(name, url, id, mpModel, mpLowModel);
            const before = Array.from(sublist.children).find(
                c => c.tagName === "LI" && c.textContent.localeCompare(name, undefined, { sensitivity: "base" }) > 0
            );
            sublist.insertBefore(entry, before || null);
        }
        return true;
    }

    function watchExtrasPanel() {
        const panel = document.querySelector(".geofs-extras-list");
        ensureEntriesInExtras();
        new MutationObserver(() => ensureEntriesInExtras())
            .observe(panel, { childList: true, subtree: true });
    }

    document.addEventListener("click", (e) => {
        const t = e.target.closest && e.target.closest("[data-addon-entry]");
        if (t) {
            e.stopPropagation();
            loadAircraft(
                t.getAttribute("data-addon-name"),
                t.getAttribute("data-addon-json"),
                t.getAttribute("data-addon-id"),
                t.getAttribute("data-addon-mp") || "",
                t.getAttribute("data-addon-mplow") || ""
            );
        }
    }, true);

    /* ------------------------------------------------------------------ *
     *  UI 2: 専用ボタン（Extra Vehicles が無い場合のフォールバック）
     *  ※ こちらはカテゴリ分けをせず、全機体を1つの欄に並べる
     * ------------------------------------------------------------------ */
    function setupStandaloneUI() {
        const aircraftButton = document.querySelector('button[data-toggle-panel=".geofs-aircraft-list"]');
        const aircraftPanel = document.querySelector(".geofs-aircraft-list");
        if (!aircraftButton || !aircraftPanel || document.getElementById("addon-loader-button")) return;

        const btn = aircraftButton.cloneNode(true);
        btn.textContent = "Add-on";
        btn.id = "addon-loader-button";
        btn.setAttribute("data-toggle-panel", ".geofs-addon-loader-list");
        aircraftButton.parentNode.insertBefore(btn, aircraftButton);

        const panel = document.createElement("ul");
        panel.className = "geofs-list geofs-addon-loader-list geofs-toggle-panel";
        panel.innerHTML = `<div style="padding-left: 20px;"><h4 style="margin: 0 0 8px 0;">Add-on Aircraft</h4></div>
            <li class="geofs-list-collapsible-item">Aircraft<ul class="geofs-collapsible"></ul></li>`;
        const sub = panel.querySelector("ul.geofs-collapsible");
        for (const [name, url, id, mpModel, mpLowModel] of AIRCRAFT_LIST) sub.appendChild(createEntry(name, url, id, mpModel, mpLowModel));
        aircraftPanel.parentNode.insertBefore(panel, aircraftPanel.nextSibling);
        log("Extra Vehicles not found -> standalone button added");
    }

    /* ------------------------------------------------------------------ *
     *  起動: GeoFS → Extras パネルの順に待つ
     * ------------------------------------------------------------------ */
    let readySince = 0;
    let registered = false;
    const timer = setInterval(() => {
        if (!(window.geofs && geofs.aircraft && geofs.aircraft.instance && window.$)) return;
        if (!readySince) readySince = Date.now();

        // マルチプレイ用登録とギアのフックは、GeoFS が準備できた時点で1回だけ開始
        if (!registered) { registered = true; registerAll(); }

        if (document.querySelector(".geofs-extras-list")) {
            clearInterval(timer);
            watchExtrasPanel();
            log("entries added to GeoFS Extra Vehicles panel");
        } else if (Date.now() - readySince > EXTRAS_WAIT_MS) {
            clearInterval(timer);
            setupStandaloneUI();
        }
    }, 500);
})();
