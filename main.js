// ==UserScript==
// @name         GeoFS Extra Vehicles Add-on Loader
// @version      2.0
// @description  aircraft.json の raw URL と名前を1行書くだけで、GeoFS Extra Vehicles の一覧に機体を追加する（Extra Vehicles が無い場合は専用ボタンで代用）
// @match        https://geo-fs.com/geofs.php*
// @match        https://*.geo-fs.com/geofs.php*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=geo-fs.com
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    /* ------------------------------------------------------------------ *
     *  ★ ここに機体を追加する（1行 = 1機体）
     *  書式:  ["表示名", "aircraft.json の raw URL"],
     *  ・モデル(.glb)等は aircraft.json と同じフォルダにある前提です
     *  ・行頭に // を付けるとその機体は無効になります
     * ------------------------------------------------------------------ */
    const AIRCRAFT_LIST = [
        ["Boeing RC-135U Combat Sent", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/rc135uaircraft.json"],
        ["Boeing RC-135W Rivet Joint", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/rc135waircraft.json"],
        ["Boeing E-3G Sentry", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/e3gaircraft.json"],
        ["Boeing E-8C Joint-STARS", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/e8caircraft.json"],
        ["Boeing KC-135E Stratotanker", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/kc135eaircraft.json"],
        ["Boeing KC-46A Pegasus", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/kc46aircraft.json"],
        ["Boeing KC-767", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/kc767aircraft.json"],
        ["Kawasaki C-1", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/c1aircraft.json"],
        ["NAMC YS-11A", "https://raw.githubusercontent.com/OC135/test8/refs/heads/main/ys11aaircraft.json"],
        // ["機体名", "https://raw.githubusercontent.com/ユーザー/リポジトリ/refs/heads/main/aircraft.json"],
    ];

    // マルチプレイヤーサーバーに送る機体ID
    const MP_ID = "9035";

    // Extra Vehicles のパネルを待つ最大時間(ms)。超えたら専用ボタンにフォールバック
    const EXTRAS_WAIT_MS = 30000;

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

    /* ------------------------------------------------------------------ *
     *  モデルURLの正規化 + 存在しないモデルの除去
     *  ・同じフォルダの絶対URL -> 相対パスに変換（GeoFSがフォルダを二重に付けるのを防ぐ）
     *  ・相対パスのモデルが404なら外す（子パーツも一緒に外す）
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
            // 外したパーツの子は一緒に外す（コックピットのレバー類など）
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
     *  機体の読み込み
     * ------------------------------------------------------------------ */
    async function loadAircraft(name, url) {
        try {
            notify("Loading " + name + "...");

            const res = await fetch(url, { cache: "no-store" });
            if (!res.ok) { notify(name + ": aircraft.json を取得できません (" + res.status + ")"); return; }

            let def;
            try { def = JSON.parse(await res.text()); }
            catch (e) { notify(name + ": aircraft.json が不正なJSONです"); return; }
            if (!Array.isArray(def)) def = [def];

            // aircraft.json のあるフォルダ (末尾 "/")
            const base = url.substring(0, url.lastIndexOf("/") + 1);

            await sanitizeModels(def, base);

            // multiplayer.glb があればそれを、無ければ root パーツのモデルを使う
            const rootPart = (def[0].parts || []).find(p => p.name === "root" || p.type === "root");
            const rootModel = rootPart && rootPart.model ? rootPart.model : "";
            const mpOk = await exists(base + "multiplayer.glb");
            const multiplayerFiles = mpOk
                ? [base + "multiplayer.glb", base + "multiplayer-low.glb"]
                : (rootModel ? [/^https?:/.test(rootModel) ? rootModel : base + rootModel] : []);

            const record = {
                id: "custom_" + Date.now(),
                name: name,
                fullPath: base,
                isPremium: false,
                isCommunity: false,
                definition: btoa(unescape(encodeURIComponent(JSON.stringify(def)))),
                multiplayerFiles: multiplayerFiles
            };

            const inst = geofs.aircraft.instance;
            const parsed = inst.parseRecord(JSON.stringify(record));
            if (!parsed) { notify(name + ": 定義の解析に失敗しました"); return; }

            inst.unloadAircraft();
            record.id = MP_ID;
            inst.id = MP_ID;
            inst.fullPath = record.fullPath;
            inst.aircraftRecord = record;
            inst.init(parsed, inst.getCurrentCoordinates());
            log("loaded:", name);
        } catch (e) {
            console.error("[GeoFS AddOn Loader] load error", e);
            notify(name + ": 読み込みエラー (コンソール参照)");
        }
    }

    /* ------------------------------------------------------------------ *
     *  UI 1: Extra Vehicles パネルへ追加
     * ------------------------------------------------------------------ */
    function createEntry(name, url) {
        // data-url は付けない（Extra Vehicles が li[data-url] を独自にDLしようとして壊れるため）
        const li = document.createElement("li");
        li.setAttribute("data-addon-entry", "1");
        li.setAttribute("data-addon-name", name);
        li.setAttribute("data-addon-json", url);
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

    function ensureEntriesInExtras() {
        const panel = document.querySelector(".geofs-extras-list");
        if (!panel) return false;

        const cats = Array.from(panel.querySelectorAll(":scope > li.geofs-list-collapsible-item"));
        const aircraftCat = cats.find(li => categoryTitle(li) === "Aircraft");
        const about = cats.find(li => categoryTitle(li) === "About");
        if (!aircraftCat && !about) return false;   // まだ読み込み中

        let sublist;
        if (aircraftCat) {
            sublist = aircraftCat.querySelector("ul.geofs-collapsible");
        } else {
            // Aircraft カテゴリが無い場合は自前のカテゴリを作る
            let own = panel.querySelector("[data-addon-category]");
            if (!own) {
                own = document.createElement("li");
                own.className = "geofs-list-collapsible-item";
                own.setAttribute("data-addon-category", "1");
                own.appendChild(document.createTextNode("Add-on Aircraft"));
                const sub = document.createElement("ul");
                sub.className = "geofs-collapsible";
                own.appendChild(sub);
                panel.insertBefore(own, about);
            }
            sublist = own.querySelector("ul.geofs-collapsible");
        }
        if (!sublist) return false;

        for (const [name, url] of AIRCRAFT_LIST) {
            const already = Array.from(sublist.querySelectorAll("[data-addon-entry]"))
                .some(e => e.getAttribute("data-addon-json") === url);
            if (already) continue;
            const entry = createEntry(name, url);
            // Extra Vehicles と同じくアルファベット順に挿入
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
        // Extra Vehicles は一覧を非同期で作る/作り直すので、変化のたびに追加し直す
        new MutationObserver(() => ensureEntriesInExtras())
            .observe(panel, { childList: true, subtree: true });
    }

    // クリック処理（パネルが作り直されても動くよう委譲）
    document.addEventListener("click", (e) => {
        const t = e.target.closest && e.target.closest("[data-addon-entry]");
        if (t) {
            e.stopPropagation();
            loadAircraft(t.getAttribute("data-addon-name"), t.getAttribute("data-addon-json"));
        }
    }, true);

    /* ------------------------------------------------------------------ *
     *  UI 2: 専用ボタン（Extra Vehicles が無い場合のフォールバック）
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
        for (const [name, url] of AIRCRAFT_LIST) sub.appendChild(createEntry(name, url));
        aircraftPanel.parentNode.insertBefore(panel, aircraftPanel.nextSibling);
        log("Extra Vehicles not found -> standalone button added");
    }

    /* ------------------------------------------------------------------ *
     *  起動: GeoFS → Extras パネルの順に待つ
     * ------------------------------------------------------------------ */
    let readySince = 0;
    const timer = setInterval(() => {
        if (!(window.geofs && geofs.aircraft && geofs.aircraft.instance && window.$)) return;
        if (!readySince) readySince = Date.now();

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
