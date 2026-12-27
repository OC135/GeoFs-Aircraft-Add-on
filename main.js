// ==UserScript==
// @name         GeoFS Extra Vehicles Add-on Loader
// @version      5.2
// @description  aircraft.json の raw URL・名前・機体ID・カテゴリを1行書くだけで、GeoFS Extra Vehicles の一覧に機体を追加する。導入者同士ならマルチプレイでも機体モデルとギアの出入りが見える（ギアドアは常時表示）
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
        ["Type10 MBT", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/type10aircraft.json", "9110", "", "", "Ground Vehicles"],
        ["Type16 MGS", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/type16aircraft.json", "9111", "", "", "Ground Vehicles"],
        ["Type25 RCV", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/type25aircraft.json", "9115", "", "", "Ground Vehicles"],
        ["Type99 SPH", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/type99aircraft.json", "9116", "", "", "Ground Vehicles"],
        ["HMV", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/hmvaircraft.json", "9117", "", "", "Ground Vehicles"],
        ["HMV Cargo Bed", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/hmvcvaircraft.json", "9118", "", "", "Ground Vehicles"],
        ["HMV Open Top", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/hmvotaircraft.json", "9119", "", "", "Ground Vehicles"],
        ["M1128 Stryker MGS", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/m1128aircraft.json", "9112", "", "", "Ground Vehicles"],
        ["M1A2 Abrams MBT", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/m1a2aircraft.json", "9113", "", "", "Ground Vehicles"],
        ["T-90M Arena-M MBT", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/t90maircraft.json", "9114", "", "", "Ground Vehicles"],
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

    function registerAll() {
        installGearHook();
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
