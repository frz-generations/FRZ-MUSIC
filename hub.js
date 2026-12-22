/* Accounts, playlists, jam (beta), YouTube/Spotify links (beta), loop modes, volume, back button. */
(() => {
  // ---- shared clock: the best (lowest round-trip) sample against the server clock ----
  const smp = []; let off = 0;
  const nowS = () => Date.now() + off;
  async function api(body) {
    const t0 = Date.now(), j = await post(body), t1 = Date.now();
    if (j && j.now) { smp.push({ r: t1 - t0, o: j.now - (t0 + t1) / 2 }); if (smp.length > 8) smp.shift(); off = smp.reduce((m, x) => x.r < m.r ? x : m).o }
    return j;
  }
  let auth = null, prof = { saved: [], playlists: [] }, media = [], contrib = null, look = {}, tab = "profile", jam = null, nudge = +localStorage.frzNudge || 0, timers = [];
  try { auth = JSON.parse(localStorage.frzAuth || "null"); prof = JSON.parse(localStorage.frzProf || "null") || prof; media = JSON.parse(localStorage.frzMedia || "[]"); look = JSON.parse(localStorage.frzLook || "{}") } catch {}
  const keep = () => { try { localStorage.frzAuth = JSON.stringify(auth); localStorage.frzProf = JSON.stringify(prof); localStorage.frzMedia = JSON.stringify(media); localStorage.frzLook = JSON.stringify(look) } catch {} };
  const guest = () => jam && jam.role === "guest";
  const denied = () => toast("Only the host controls the jam.");
  const saveProf = () => { keep(); mark(); return api({ action: "profile_set", token: auth.token, profile: prof }).catch(e => toast(e.message)) };
  async function loadProf() {
    if (!auth) return;
    try { const j = await api({ action: "me", token: auth.token }); prof = j.profile; media = j.media || []; auth.name = j.name; adoptLook(); keep() }
    catch (e) { if (/log in/i.test(e.message)) { auth = null; localStorage.removeItem("frzAuth") } }
    mark(); drawBar();
  }
  const asSong = m => ({ id: m.id, title: m.title, artist: (auth && auth.name) || "Me", album: "My media", albumSlug: "my-media", slug: m.id, driveId: m.driveId, cover: m.cover });
  const ent = it => {
    if (typeof it === "object") return { t: (it.title || it.link) + (it.author ? " · " + it.author : ""), link: it };
    const s = songs.find(x => x.id === it); if (s) return { t: s.locked ? "Locked song" : s.title, s };
    const m = media.find(x => x.id === it); return m ? { t: m.title + " (mine)", m } : { t: "Removed or locked song" };
  };

  // ---- YouTube and Spotify (beta): official embeds only; their ads and previews are their own ----
  const yt = id => /^[\w-]{11}$/.test(id) && { kind: "yt", embed: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1` };
  function parseLink(u) {
    try {
      const x = new URL(String(u).trim()), h = x.hostname.replace(/^(www|m|music)\./, "");
      if (h === "youtu.be") return yt(x.pathname.slice(1));
      if (h === "youtube.com") {
        const l = x.searchParams.get("list"), v = x.searchParams.get("v");
        if (l && !v && /^[\w-]+$/.test(l)) return { kind: "yt", embed: `https://www.youtube-nocookie.com/embed/videoseries?list=${l}&autoplay=1&playsinline=1` };
        return yt(v || (x.pathname.match(/\/(shorts|embed|live)\/([\w-]{11})/) || [])[2] || "");
      }
      if (h === "open.spotify.com") { const m = x.pathname.match(/\/(track|album|playlist|episode|show|artist)\/(\w+)/); return m && { kind: "sp", embed: `https://open.spotify.com/embed/${m[1]}/${m[2]}` } }
    } catch {}
    return null;
  }
  const box = document.createElement("div"); box.id = "linkbox"; box.hidden = true;
  box.innerHTML = `<div class="lbar" tabindex="0" role="group" aria-label="Player. Drag to move it, or use the arrow keys."><img src="/logo.jpg" alt="" width="36" height="36"><span class="ltxt"><b class="lt"></b><small class="la"></small></span><button class="ghost" data-sz>Smaller</button><button class="ghost" data-sv>Save</button><button class="ghost" data-x aria-label="Close player">Close</button></div><iframe title="YouTube or Spotify player" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin"></iframe><div class="lgrip" tabindex="0" role="separator" aria-label="Resize player. Use the arrow keys."></div>`;
  document.body.append(box);
  const bar = box.querySelector(".lbar"), grip = box.querySelector(".lgrip"), fr = box.querySelector("iframe");
  let kind = "yt", linkNow = { link: "", title: "", author: "" };
  const minH = () => kind === "sp" ? 190 : 270;
  const size = (w, h) => { box.style.width = Math.max(200, Math.min(innerWidth, w)) + "px"; box.style.height = Math.max(minH(), Math.min(innerHeight, h)) + "px" };
  const place = (l, t) => { const r = box.getBoundingClientRect(); box.style.left = Math.max(0, Math.min(innerWidth - r.width, l)) + "px"; box.style.top = Math.max(0, Math.min(innerHeight - 60, t)) + "px"; box.style.right = box.style.bottom = "auto" };
  bar.onpointerdown = e => { if (e.target.closest("button")) return; const r = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; bar.setPointerCapture(e.pointerId); bar.onpointermove = m => place(m.clientX - dx, m.clientY - dy); bar.onpointerup = () => { bar.onpointermove = null } };
  const arrows = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] };
  bar.onkeydown = e => { const k = arrows[e.key]; if (!k) return; e.preventDefault(); const r = box.getBoundingClientRect(); place(r.left + k[0], r.top + k[1]) };
  grip.onpointerdown = e => { const r = box.getBoundingClientRect(); grip.setPointerCapture(e.pointerId); grip.onpointermove = m => size(m.clientX - r.left, m.clientY - r.top); grip.onpointerup = () => { grip.onpointermove = null } };
  grip.onkeydown = e => { const k = arrows[e.key]; if (!k) return; e.preventDefault(); size(box.offsetWidth + k[0], box.offsetHeight + k[1]) };
  box.querySelector("[data-x]").onclick = () => { box.hidden = true; fr.src = "about:blank" };
  box.querySelector("[data-sz]").onclick = e => { const s = box.classList.toggle("small"); size(s ? 240 : 340, s ? 0 : 300); e.target.textContent = s ? "Larger" : "Smaller" };
  box.querySelector("[data-sv]").onclick = () => {
    if (!auth) return toast("Log in to save songs to your profile.");
    if (prof.saved.some(x => x.link === linkNow.link)) return toast("Already saved.");
    prof.saved.push({ ...linkNow, title: linkNow.title || linkNow.link }); saveProf(); toast("Saved to your profile.");
  };
  const showMeta = () => { box.querySelector(".lt").textContent = linkNow.title || "Loading details…"; box.querySelector(".la").textContent = linkNow.author || (kind === "sp" ? "Spotify" : "YouTube") };
  async function details(url) {
    const p = parseLink(url);
    try { const r = await fetch((p.kind === "yt" ? "https://www.youtube.com/oembed?format=json&url=" : "https://open.spotify.com/oembed?url=") + enc(url)), j = await r.json(); return { title: j.title || "", author: j.author_name || "" } } catch { return { title: "", author: "" } }
  }
  function playLink(url, meta) {
    const p = parseLink(url); if (!p) return toast("Paste a YouTube or Spotify link.");
    a.pause(); kind = p.kind; linkNow = { link: url, title: meta?.title || "", author: meta?.author || "" };
    box.hidden = false; fr.src = p.embed; size(box.offsetWidth || 340, Math.max(box.offsetHeight || 300, minH())); showMeta(); dlg.open && dlg.close();
    if (!linkNow.title) details(url).then(d => { if (linkNow.link === url) { linkNow.title = d.title; linkNow.author = d.author; showMeta() } });
  }

  // ---- playing lists ----
  function playItems(items) {
    const os = items.map(ent), list = os.map(o => o.m ? asSong(o.m) : o.s && !locked(o.s) ? full(o.s) : null).filter(Boolean);
    if (!list.length) { const l = os.find(o => o.link); return l ? playLink(l.link.link, l.link) : toast("Nothing playable here. Songs may be locked or removed.") }
    queue = list; cur = 0; added = 0; dlg.open && dlg.close(); start();
  }

  // ---- panel ----
  const dlg = document.createElement("dialog"); dlg.id = "hub"; dlg.setAttribute("aria-label", "Account, playlists and jam"); document.body.append(dlg);
  const sty = document.createElement("style");
  sty.textContent = `:focus-visible{outline:3px solid #7cc4ff!important;outline-offset:2px}
.skip{position:absolute;left:-999px}.skip:focus{left:8px;top:8px;z-index:99;background:#fff;color:#000;padding:8px 12px;border-radius:8px}
#hub{width:min(580px,94vw);max-height:88vh;overflow:auto;background:#10162e;color:#f4f6ff;border:1px solid #ffffff30;border-radius:18px;padding:18px}
#hub::backdrop{background:#000b}#hub input,#hub select{width:100%;margin:4px 0 10px;padding:12px;min-height:44px;border-radius:12px;border:1px solid #ffffff40;background:#0a0f22;color:inherit}
#hub button{min-height:44px}.hubbar{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}#hub ul{list-style:none;padding:0;margin:6px 0 14px}
#hub li{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:6px 0;border-bottom:1px solid #ffffff18}#hub li span{flex:1;min-width:0;overflow-wrap:anywhere}
#hub li select{width:auto;margin:0}.acts{display:flex;gap:8px;flex-wrap:wrap}.jid{font:800 2rem monospace;letter-spacing:.1em}
[data-fav]{opacity:.5}[data-fav].faved{opacity:1;color:#ff5c8a}
[data-c=repeat][data-mode=one]{position:relative}[data-c=repeat][data-mode=one]::after{content:"1";position:absolute;right:7px;bottom:3px;font:700 11px sans-serif}
#linkbox{position:fixed;right:12px;bottom:96px;width:340px;height:300px;max-width:100vw;z-index:55;display:flex;flex-direction:column;background:#10162e;border:1px solid #ffffff30;border-radius:14px;padding:6px;box-shadow:0 12px 40px #000a}
#linkbox[hidden]{display:none}.lbar{display:flex;gap:8px;align-items:center;cursor:grab;touch-action:none;padding:2px}.lbar img{border-radius:8px;flex:none}.ltxt{flex:1;min-width:0}.ltxt b,.ltxt small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lbar button{min-height:36px;padding:6px 10px;font-size:.8rem}#linkbox iframe{flex:1;min-height:0;width:100%;border:0;border-radius:10px;margin-top:6px}
.lgrip{position:absolute;right:0;bottom:0;width:28px;height:28px;cursor:nwse-resize;touch-action:none;background:linear-gradient(135deg,transparent 50%,#fffa 50%);border-radius:0 0 14px 0}
#jbadge{margin-left:8px}@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;
  document.head.append(sty);
  const sty2 = document.createElement("style");
  sty2.textContent = `#acct{max-width:960px;margin:0 auto;padding:4px 20px 12px;display:flex;flex-wrap:wrap;gap:8px;align-items:center}#acct .hi{font-weight:800;margin-right:6px}#acct button{min-height:44px}
.note{background:#ffffff12;border:1px solid #ffffff25;border-radius:12px;padding:10px 12px;font-size:.92rem}.cbox{border:1px solid #62b8ff;border-radius:14px;padding:12px;margin:12px 0}
.chk{display:flex;gap:10px;align-items:flex-start}#hub .chk input{width:auto;min-height:0;margin:4px 0 0}.hubmsg{margin:0 0 8px;color:#ffb4b4;font-weight:600}.hubmsg:empty{display:none}
#toast[popover]{inset:auto;top:16px;left:50%;margin:0;border:0;translate:-50% 0}`;
  document.head.append(sty2);
  const acct = document.createElement("nav"); acct.id = "acct"; acct.setAttribute("aria-label", "Your account");
  document.querySelector("header").after(acct);
  const drawBar = () => {
    acct.innerHTML = (auth ? `<span class="hi">Hi, ${esc(auth.name || auth.u || "")}</span><button data-o="profile">Profile</button><button class="ghost" data-o="media">My media</button>` : `<span class="hi">Welcome to FRZ Music</span><button data-o="profile">Log in or create account</button>`)
      + `<button class="ghost" data-o="jam">Jam${jam ? " · " + esc(jam.id) : ""}</button><button class="ghost" data-o="look">Look</button><button class="ghost" data-o="links">YouTube &amp; Spotify</button>` + (auth ? `<button class="ghost" data-out>Log out</button>` : "");
  };
  acct.onclick = e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.out) logout(); else openHub(b.dataset.o) };
  function logout() { auth = null; prof = { saved: [], playlists: [] }; media = []; contrib = null; localStorage.removeItem("frzAuth"); localStorage.removeItem("frzProf"); localStorage.removeItem("frzMedia"); drawBar(); mark(); if (dlg.open) draw(); toast("You are logged out.") }
  // Messages must show above the open panel: put the toast in the top layer and mirror it inside the panel.
  const tt = $("toast");
  if (tt && tt.showPopover) { tt.setAttribute("popover", "manual"); new MutationObserver(() => { const m = tt.textContent.trim(); try { if (tt.matches(":popover-open")) tt.hidePopover(); if (m) tt.showPopover() } catch {} const hm = $("hubmsg"); if (m && hm && dlg.open) hm.textContent = m }).observe(tt, { childList: true, characterData: true, subtree: true }) }

  // ---- look: theme, colours and layout ----
  const DEF = { theme: "neon", accent: "", cols: "1", dens: "comfy", tile: "normal", text: "normal", motion: "on" };
  const THEMES = { neon: {},
    midnight: { "--bg": "#0a0a0f", "--panel": "#14141c", "--panel2": "#1c1c28", "--line": "#2a2a3a", "--blue": "#8f9bff", "--sky": "#c4cbff", "--orange": "#e5e7ff", "--amber": "#c9cdf5" },
    sunset: { "--bg": "#150a1f", "--panel": "#1f1030", "--panel2": "#2a1640", "--line": "#43245f", "--blue": "#b44bff", "--sky": "#e08bff", "--orange": "#ff5c8a", "--amber": "#ffb36b" },
    forest: { "--bg": "#06140e", "--panel": "#0b2016", "--panel2": "#10301f", "--line": "#1d4a31", "--blue": "#2fd08a", "--sky": "#7bf0b8", "--orange": "#d6ff4a", "--amber": "#f2ff9a" },
    light: { "--bg": "#f3f5ff", "--panel": "#ffffff", "--panel2": "#e9edfb", "--line": "#cfd6ef", "--ink": "#10162e", "--dim": "#4a5580", "--blue": "#1f6fe0", "--sky": "#1553b0", "--orange": "#d9560b", "--amber": "#b84500" } };
  const lookEl = document.createElement("style"); document.head.append(lookEl);
  function applyLook(save) {
    const L = { ...DEF, ...look }, v = { ...(THEMES[L.theme] || {}) };
    if (L.accent) { v["--orange"] = L.accent; v["--amber"] = `color-mix(in srgb, ${L.accent} 70%, white)` }
    lookEl.textContent = `:root{${Object.entries(v).map(([k, x]) => k + ":" + x).join(";")};--grad:linear-gradient(110deg,var(--blue),var(--orange))}`
      + (L.theme === "light" ? "html{color-scheme:light}" : "")
      + "#bg{background-color:var(--bg);background-image:radial-gradient(circle at 12% 8%,color-mix(in srgb,var(--blue) 33%,transparent),transparent 38%),radial-gradient(circle at 92% 92%,color-mix(in srgb,var(--orange) 27%,transparent),transparent 40%)}"
      + (L.cols === "2" ? "#view{display:flex;flex-wrap:wrap;gap:0 12px}#view>*{flex:0 0 100%}#view>.song{flex:1 1 calc(50% - 12px);min-width:260px}" : "")
      + (L.dens === "compact" ? ".song{padding:3px 6px!important}h2{margin:18px 0 8px}" : "")
      + (L.tile === "large" ? ".grid{grid-template-columns:repeat(auto-fill,minmax(220px,1fr))!important}" : L.tile === "small" ? ".grid{grid-template-columns:repeat(auto-fill,minmax(110px,1fr))!important}" : "")
      + `html{font-size:${{ normal: "100%", large: "112%", xl: "125%" }[L.text] || "100%"}}` + (L.motion === "off" ? "*{animation:none!important;transition:none!important}" : "");
    if (save) { try { localStorage.frzLook = JSON.stringify(look) } catch {} if (auth) { prof.look = look; clearTimeout(applyLook.t); applyLook.t = setTimeout(saveProf, 800) } }
  }
  function adoptLook() { if (prof.look && Object.keys(prof.look).length) look = prof.look; else if (Object.keys(look).length) prof.look = look; applyLook() }
  function openHub(t) { tab = t; draw(); dlg.showModal() }
  const names = { profile: "Profile", media: "My media", jam: "Jam (beta)", links: "YouTube & Spotify (beta)", look: "Look" };
  function draw() {
    const body = { profile: pHtml, media: mHtml, jam: jHtml, links: lHtml, look: kHtml }[tab]();
    dlg.innerHTML = `<div class="hubbar" role="tablist">${Object.keys(names).map(t => `<button role="tab" aria-selected="${t === tab}" class="${t === tab ? "" : "ghost"}" data-tab="${t}">${names[t]}</button>`).join("")}<button class="ghost" data-a="close">Close</button></div><p id="hubmsg" class="hubmsg" role="alert"></p>${body}`;
  }
  const NOTE = `<p class="note"><b>Where your files go:</b> songs you add are saved to FRZ Drive, so FRZ admins can view them. If you choose to contribute one, an admin may move it to the main library. Then your name becomes the author, and you choose the album name. Nothing goes to the main library unless you allow it.</p>`;
  const ST = { private: "Only you", pending: "Waiting for admin", approved: "In the main library", rejected: "Not accepted" };
  const sOpts = () => prof.playlists.map((p, i) => `<option value="${i}">${esc(p.name)}</option>`).join("");
  const cbox = () => !contrib ? "" : `<div class="cbox" role="group" aria-label="Contribute"><h4>Contribute ${contrib.kind === "playlist" ? "playlist" : "song"}</h4><p>${contrib.ids.length} song${contrib.ids.length > 1 ? "s" : ""}. The author name will be <b>${esc(auth.name || auth.u)}</b>. You choose the album name.</p>
    <label>Album name<input id="ca" maxlength="100" value="${esc(contrib.name)}"></label><label class="chk"><input id="cg" type="checkbox"> I allow FRZ admins to view this and add it to the main library under my name.</label>
    <div class="acts"><button data-a="csend">Send to admins</button><button class="ghost" data-a="ccancel">Cancel</button></div></div>`;
  function pHtml() {
    if (!auth) return `<p>Log in to keep saved songs, playlists and your own media. Everyone can listen without an account.</p>${NOTE}
      <label>Username<input id="au" autocomplete="username"></label><label>Password (6+ characters)<input id="ap" type="password" autocomplete="current-password"></label>
      <label>Display name (new accounts only)<input id="an" autocomplete="nickname"></label>
      <label class="chk"><input id="ak" type="checkbox"> I understand how my files are stored (needed to create an account)</label>
      <div class="acts"><button data-a="signin">Log in</button><button class="ghost" data-a="signup">Create account</button></div>`;
    const opts = sOpts();
    return `<p><b>Hi, ${esc(auth.name || auth.u || "")}</b></p>${cbox()}
      <h3>Saved</h3><ul>${prof.saved.map((it, i) => `<li><span>${esc(ent(it).t)}</span><button class="ghost" data-a="ps" data-i="${i}" aria-label="Play ${esc(ent(it).t)}">Play</button>${prof.playlists.length ? `<select data-add="s:${i}" aria-label="Add to playlist"><option value="">+ Playlist</option>${opts}</select>` : ""}<button class="ghost" data-a="rs" data-i="${i}" aria-label="Remove ${esc(ent(it).t)}">Remove</button></li>`).join("") || "<li>Tap the heart on any song to save it here.</li>"}</ul>
      <h3>Playlists</h3><label>New playlist name<input id="pn" maxlength="60"></label><button data-a="newpl">Create playlist</button>
      ${prof.playlists.map((p, pi) => `<h4>${esc(p.name)}</h4><div class="acts"><button data-a="pp" data-p="${pi}">Play all</button><button class="ghost" data-a="pcontrib" data-p="${pi}">Contribute playlist</button><button class="ghost" data-a="dp" data-p="${pi}">Delete playlist</button></div><ul>${p.items.map((it, ii) => `<li><span>${esc(ent(it).t)}</span><button class="ghost" data-a="ri" data-p="${pi}" data-i="${ii}" aria-label="Remove from playlist">Remove</button></li>`).join("")}</ul>`).join("")}`;
  }
  function mHtml() {
    if (!auth) return `<p>Log in to save your own songs.</p><div class="acts"><button data-tab="profile">Log in or create account</button></div>`;
    const opts = sOpts(), open = m => m.status === "private" || m.status === "rejected";
    return `${NOTE}<h3>Add a song to your account</h3><p>It stays private to you and needs no approval.</p>
      <label>Audio file (up to 25 MB)<input id="mf" type="file" accept="audio/*"></label><label>Title<input id="mt" maxlength="100"></label>
      <label>Cover (optional. An MP3’s own cover is used if you skip this)<input id="mc" type="file" accept="image/*"></label><button data-a="madd">Save to my media</button>
      ${cbox()}<h3>My media</h3><ul>${media.map((m, i) => `<li><span>${esc(m.title)}<small>${ST[m.status] || ""}${m.status === "rejected" && m.note ? ": " + esc(m.note) : ""}${m.status !== "private" && m.album ? " · album " + esc(m.album) : ""}</small></span>
        <button class="ghost" data-a="mp" data-i="${i}" aria-label="Play ${esc(m.title)}">Play</button>${open(m) ? `<button class="ghost" data-a="mcontrib" data-i="${i}">Contribute song</button>` : ""}${m.status === "pending" ? `<button class="ghost" data-a="mwith" data-i="${i}">Withdraw</button>` : ""}
        ${prof.playlists.length ? `<select data-add="m:${i}" aria-label="Add to playlist"><option value="">+ Playlist</option>${opts}</select>` : ""}${open(m) ? `<button class="ghost" data-a="mdel" data-i="${i}">${m.sure ? "Confirm delete" : "Delete"}</button>` : ""}</li>`).join("") || "<li>No songs yet.</li>"}</ul>`;
  }
  const sel = (id, label, opts, val) => `<label>${label}<select id="${id}">${opts.map(([v, t]) => `<option value="${v}"${v === val ? " selected" : ""}>${t}</option>`).join("")}</select></label>`;
  function kHtml() {
    const L = { ...DEF, ...look };
    return `<p>Change how FRZ Music looks. ${auth ? "Your choices are saved to your account, so they follow you." : "Your choices are saved on this device. Log in to take them with you."}</p>`
      + sel("lk_theme", "Theme", [["neon", "Neon (default)"], ["midnight", "Midnight"], ["sunset", "Sunset"], ["forest", "Forest"], ["light", "Light"]], L.theme)
      + `<label>Accent colour<input id="lk_accent" type="color" value="${L.accent || "#ff8a1f"}"></label>`
      + sel("lk_cols", "Song list", [["1", "One column"], ["2", "Two columns"]], L.cols) + sel("lk_dens", "Spacing", [["comfy", "Comfortable"], ["compact", "Compact"]], L.dens)
      + sel("lk_tile", "Album tiles", [["small", "Small"], ["normal", "Normal"], ["large", "Large"]], L.tile) + sel("lk_text", "Text size", [["normal", "Normal"], ["large", "Large"], ["xl", "Extra large"]], L.text)
      + sel("lk_motion", "Animations", [["on", "On"], ["off", "Off"]], L.motion) + `<div class="acts"><button class="ghost" data-a="lreset">Reset to default</button></div>`;
  }
  function jHtml() {
    if (jam) return `<p>You are ${jam.role === "host" ? "the host of" : "in"} jam</p><div class="jid">${esc(jam.id)}</div><p>${jam.role === "guest" ? "Host: " + esc(jam.host || "") + ". The host controls play, pause, seek and songs." : "Share this ID and the passcode. Start any song and everyone follows it."}</p>
      <label>Fine-tune this device (milliseconds, + plays later)<input id="nj" type="range" min="-500" max="500" step="10" value="${nudge}"></label><p id="nv">${nudge} ms</p>
      <div class="acts">${jam.role === "host" ? `<button class="ghost" data-a="copyid">Copy ID</button>` : ""}<button data-a="leave">${jam.role === "host" ? "End jam" : "Leave jam"}</button></div>`;
    return `<p>Beta. Devices follow one host on a shared clock and correct themselves as they play. Expect them to line up within a fraction of a second, not to the exact millisecond.</p>
      <h3>Start a jam</h3><label>Passcode (required)<input id="jp" type="password" autocomplete="new-password"></label><button data-a="jcreate">Create jam</button>${auth ? "" : "<p>Log in first to start a jam.</p>"}
      <h3>Join a jam</h3><label>Jam ID (like FRMJ-AB12)<input id="ji" autocapitalize="characters"></label><label>Passcode<input id="jq" type="password"></label><button data-a="jjoin">Join jam</button>`;
  }
  const lHtml = () => `<p>Beta. These play in YouTube’s and Spotify’s own players. Their ads and 30-second previews are decided by them and can’t be removed. They don’t work offline and don’t sync in a jam.</p>
    <label>YouTube or Spotify link<input id="lk" inputmode="url"></label><div class="acts"><button data-a="lplay">Play</button><button class="ghost" data-a="lsave">Save to profile</button></div>`;

  dlg.addEventListener("keydown", e => { if (e.key === "Enter" && /^(au|ap|an)$/.test(e.target.id)) dlg.querySelector('[data-a="signin"]')?.click() });
  dlg.addEventListener("input", e => {
    const id = e.target.id;
    if (id === "nj") { nudge = +e.target.value; localStorage.frzNudge = nudge; $("nv").textContent = nudge + " ms" }
    else if (id && id.startsWith("lk_")) { look[id.slice(3)] = e.target.value; applyLook(true) }
  });
  dlg.addEventListener("change", e => {
    const v = e.target.dataset.add; if (!v || e.target.value === "") return;
    const [src, i] = v.split(":"), p = prof.playlists[+e.target.value];
    p.items.push(src === "m" ? media[+i].id : prof.saved[+i]); saveProf(); draw(); toast("Added to " + p.name);
  });
  async function addMedia(b) {
    const f = $("mf").files[0], title = $("mt").value.trim() || (f ? f.name.replace(/\.[^.]+$/, "") : "");
    if (!f) return toast("Choose an audio file first.");
    if (f.size > 25 * 1048576) return toast("That file is over 25 MB. Compress it and try again.");
    b.disabled = true; b.textContent = "Saving to FRZ Drive…";
    try {
      const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(",")[1]); r.onerror = no; r.readAsDataURL(f) });
      const j = await api({ action: "media_add", token: auth.token, title, file: { type: f.type || "audio/mpeg", data }, cover: await shrink($("mc").files[0] || (await coverFromFile(f)) || null) });
      media = j.media; keep(); draw(); toast("Saved to your media. Only you can see it.");
    } catch (x) { b.disabled = false; b.textContent = "Save to my media"; toast(x.message) }
  }
  dlg.addEventListener("click", async e => {
    const b = e.target.closest("[data-tab],[data-a]"); if (!b) return;
    if (b.dataset.tab) { tab = b.dataset.tab; return draw() }
    const k = b.dataset.a, i = +b.dataset.i, p = +b.dataset.p;
    if (k === "close") dlg.close();
    else if (k === "signin" || k === "signup") {
      const u = $("au").value.trim().toLowerCase(), label = b.textContent;
      if (k === "signup" && !$("ak").checked) return toast("Please tick the box to confirm you understand how your files are stored.");
      b.disabled = true; b.textContent = "Please wait…";
      try {
        const j = await api({ action: k, u, p: $("ap").value, n: $("an").value, ack: $("ak").checked });
        if (j.admin) { sessionStorage.frzAdmin = JSON.stringify({ user: $("au").value.trim(), key: $("ap").value }); location.href = "/portal"; return }
        auth = { token: j.token, name: j.name, u }; prof = j.profile; media = j.media || []; adoptLook(); keep(); drawBar(); mark(); draw(); toast("Welcome, " + j.name + "!");
      } catch (x) { b.disabled = false; b.textContent = label; toast(x.message) }
    }
    else if (k === "ps") playItems([prof.saved[i]]);
    else if (k === "rs") { prof.saved.splice(i, 1); saveProf(); draw() }
    else if (k === "newpl") { const n = $("pn").value.trim(); if (!n) return toast("Give the playlist a name."); prof.playlists.push({ id: Date.now().toString(36), name: n.slice(0, 60), items: [] }); saveProf(); draw() }
    else if (k === "pp") playItems(prof.playlists[p].items);
    else if (k === "dp") { if (b.textContent !== "Confirm delete") return b.textContent = "Confirm delete"; prof.playlists.splice(p, 1); saveProf(); draw() }
    else if (k === "ri") { prof.playlists[p].items.splice(i, 1); saveProf(); draw() }
    else if (k === "mp") playItems([media[i].id]);
    else if (k === "madd") addMedia(b);
    else if (k === "mcontrib") { contrib = { ids: [media[i].id], kind: "song", name: "" }; draw() }
    else if (k === "pcontrib") {
      const ids = prof.playlists[p].items.filter(id => media.some(m => m.id === id && (m.status === "private" || m.status === "rejected")));
      if (!ids.length) return toast("This playlist has none of your own songs that can be contributed.");
      contrib = { ids, kind: "playlist", name: prof.playlists[p].name }; draw();
    }
    else if (k === "ccancel") { contrib = null; draw() }
    else if (k === "csend") {
      try { const j = await api({ action: "contribute", token: auth.token, ids: contrib.ids, kind: contrib.kind, album: $("ca").value, agree: $("cg").checked }); media = j.media; keep(); contrib = null; draw(); toast("Sent to the FRZ admins. You can withdraw it while it waits.") }
      catch (x) { toast(x.message) }
    }
    else if (k === "mwith") { try { media = (await api({ action: "media_cancel", token: auth.token, ids: [media[i].id], gid: media[i].gid })).media; keep(); draw() } catch (x) { toast(x.message) } }
    else if (k === "mdel") {
      if (!media[i].sure) { media[i].sure = true; return draw() }
      try { media = (await api({ action: "media_del", token: auth.token, id: media[i].id })).media; keep(); draw(); toast("Deleted.") } catch (x) { media[i].sure = false; draw(); toast(x.message) }
    }
    else if (k === "lreset") { look = {}; applyLook(true); draw() }
    else if (k === "lplay") playLink($("lk").value);
    else if (k === "lsave") {
      if (!auth) return toast("Log in to save links."); const url = $("lk").value.trim(); if (!parseLink(url)) return toast("Paste a YouTube or Spotify link.");
      { const d = await details(url); prof.saved.push({ link: url, title: d.title || url, author: d.author }) } saveProf(); toast("Saved to your profile."); $("lk").value = "";
    }
    else if (k === "jcreate") jamStart("create");
    else if (k === "jjoin") jamStart("join");
    else if (k === "leave") leave();
    else if (k === "copyid") { try { await navigator.clipboard.writeText(jam.id); toast("Jam ID copied.") } catch { toast(jam.id) } }
  });

  // ---- hearts on song rows ----
  function mark() { document.querySelectorAll("[data-fav]").forEach(b => { const on = prof.saved.includes(b.dataset.fav); b.classList.toggle("faved", on); b.setAttribute("aria-pressed", on); b.title = on ? "Remove from your profile" : "Save to your profile" }) }
  new MutationObserver(mark).observe(view, { childList: true, subtree: true });
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-fav]"); if (!b) return;
    e.stopPropagation(); if (!auth) { toast("Log in to save songs."); return openHub("profile") }
    const id = b.dataset.fav, i = prof.saved.indexOf(id); i < 0 ? prof.saved.push(id) : prof.saved.splice(i, 1); saveProf();
  }, true);

  // ---- jam ----
  const badge = () => drawBar();
  async function jamStart(kind) {
    try {
      let j;
      if (kind === "create") { if (!auth) return toast("Log in to start a jam."); j = await api({ action: "jam_create", token: auth.token, pass: $("jp").value, n: auth.name }); jam = { id: j.id, jt: j.jt, hk: j.hk, role: "host", v: 0 } }
      else { const id = $("ji").value.trim().toUpperCase(); j = await api({ action: "jam_join", id, pass: $("jq").value }); jam = { id, jt: j.jt, role: "guest", v: j.v, host: j.host, st: j.st } }
      for (let i = 0; i < 3; i++) await api({ action: "time" }).catch(() => {});
      timers.push(setInterval(follow, 400), setInterval(jam.role === "host" ? publish : poll, jam.role === "host" ? 4000 : 2000));
      if (jam.role === "host") publish();
      tab = "jam"; draw(); badge(); toast(jam.role === "host" ? "Jam started. Share the ID and passcode." : "Joined. Waiting for the host’s music.");
    } catch (e) { jam = null; toast(e.message) }
  }
  function leave(silent) {
    timers.forEach(clearInterval); timers = []; a.playbackRate = 1;
    if (jam && jam.role === "host") api({ action: "jam_end", id: jam.id, hk: jam.hk }).catch(() => {});
    jam = null; badge(); if (!silent && dlg.open) draw();
  }
  let pt;
  function publish() {
    if (!jam || jam.role !== "host") return; clearTimeout(pt);
    pt = setTimeout(() => { const s = queue[cur]; if (!s) return; api({ action: "jam_put", id: jam.id, hk: jam.hk, st: { sid: s.id, playing: !a.paused && !a.ended, pos: Math.round(a.currentTime * 1000), at: Math.round(nowS()) } }).catch(() => {}) }, 120);
  }
  for (const ev of ["play", "pause", "seeked", "loadeddata"]) a.addEventListener(ev, publish);
  async function poll() {
    if (!guest()) return;
    try { const j = await api({ action: "jam_get", id: jam.id, jt: jam.jt, v: jam.v }); if (!j.same) { jam.v = j.v; jam.st = j.st; jam.host = j.host } }
    catch (e) { if (/ended|wrong/i.test(e.message)) { toast("The jam has ended."); leave() } }
  }
  function follow() {
    const st = guest() && jam.st; if (!st) return;
    const s = songs.find(x => x.id === st.sid); if (!s || locked(s)) return;
    if (queue[cur]?.id !== st.sid) { queue = [full(s)]; cur = 0; added = 0; start(); return }
    if (a.readyState < 2) return;
    if (!st.playing) { if (!a.paused) a.pause(); a.playbackRate = 1; if (Math.abs(a.currentTime - st.pos / 1000) > .2) a.currentTime = st.pos / 1000; return }
    const want = (st.pos + nowS() - st.at + nudge) / 1000, d = want - a.currentTime;
    if (a.paused) a.play().catch(() => toast("Tap play once to allow sound in the jam."));
    if (Math.abs(d) > .35) a.currentTime = want;
    else a.playbackRate = Math.abs(d) > .04 ? 1 + Math.max(-.05, Math.min(.05, d * .6)) : 1;
  }
  for (const k of ["pp", "next", "shuffle"]) { const f = ctl[k]; ctl[k] = (...x) => guest() ? denied() : f(...x) }
  const so = $("seek").oninput; $("seek").oninput = e => guest() ? denied() : so(e);

  // ---- loop: none, this song, all songs ----
  let loop = "none"; const LN = { none: "Loop off", all: "Loop all songs", one: "Loop this song" };
  const paint = () => document.querySelectorAll('[data-c="repeat"]').forEach(b => { b.classList.toggle("on-btn", loop !== "none"); b.dataset.mode = loop; b.setAttribute("aria-label", LN[loop]); b.title = LN[loop] });
  ctl.repeat = () => { loop = loop === "none" ? "all" : loop === "all" ? "one" : "none"; a.loop = loop === "one"; paint(); toast(LN[loop]) };
  a.onended = () => { if (guest()) return; if (loop === "none" && cur >= queue.length - 1 && !(added > 0)) { document.body.classList.remove("playing"); return } step(1) };
  paint();

  // ---- back: once restarts the song, twice goes to the previous one ----
  let lp = 0;
  ctl.prev = () => { if (guest()) return denied(); const t = Date.now(); if (t - lp < 700) { lp = 0; step(-1) } else { lp = t; a.currentTime = 0 } };
  try { navigator.mediaSession.setActionHandler("previoustrack", () => ctl.prev()) } catch {}

  // ---- volume and queue button ----
  const vr = document.createElement("div"); vr.className = "row"; vr.innerHTML = `<label for="vol">Volume</label><input id="vol" type="range" min="0" max="100" aria-label="Volume">`;
  $("seek").parentElement.after(vr);
  const vol = $("vol"); vol.value = localStorage.frzVol ?? 100; a.volume = vol.value / 100;
  vol.oninput = () => { a.volume = vol.value / 100; localStorage.frzVol = vol.value };
  const mq = document.createElement("button"); mq.className = "ic"; mq.dataset.c = "queue"; mq.hidden = true; mq.title = "Open queue"; mq.setAttribute("aria-label", "Open queue"); mq.innerHTML = icon("queue");
  document.querySelector('#mini [data-c="next"]')?.before(mq);
  const _rq = renderQueue; renderQueue = function () { _rq.apply(this, arguments); mq.hidden = queue.length < 2 };
  const _st = start; start = function () { _st.apply(this, arguments); mq.hidden = queue.length < 2 };

  applyLook(); drawBar(); loadProf(); mark();
})();
