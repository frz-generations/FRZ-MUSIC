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
  let auth = null, prof = { saved: [], playlists: [] }, tab = "profile", jam = null, nudge = +localStorage.frzNudge || 0, timers = [];
  try { auth = JSON.parse(localStorage.frzAuth || "null"); prof = JSON.parse(localStorage.frzProf || "null") || prof } catch {}
  const keep = () => { try { localStorage.frzAuth = JSON.stringify(auth); localStorage.frzProf = JSON.stringify(prof) } catch {} };
  const guest = () => jam && jam.role === "guest";
  const denied = () => toast("Only the host controls the jam.");
  const saveProf = () => { keep(); mark(); return api({ action: "profile_set", token: auth.token, profile: prof }).catch(e => toast(e.message)) };
  async function loadProf() {
    if (!auth) return;
    try { const j = await api({ action: "me", token: auth.token }); prof = j.profile; auth.name = j.name; keep() }
    catch (e) { if (/log in/i.test(e.message)) { auth = null; localStorage.removeItem("frzAuth") } }
    mark();
  }
  const ent = it => typeof it === "object" ? { t: (it.title || it.link) + (it.author ? " · " + it.author : ""), link: it } : (s => ({ t: s && !s.locked ? s.title : "Removed or locked song", s }))(songs.find(x => x.id === it));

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
    const os = items.map(ent), list = os.filter(o => o.s && !locked(o.s)).map(o => full(o.s));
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
  const hb = document.createElement("button"); hb.className = "ghost"; hb.textContent = "Account & Jam"; hb.onclick = () => openHub("profile");
  const jb = document.createElement("button"); jb.id = "jbadge"; jb.hidden = true; jb.onclick = () => openHub("jam");
  document.querySelector("header").append(hb, jb);
  function openHub(t) { tab = t; draw(); dlg.showModal() }
  const names = { profile: "Profile", jam: "Jam (beta)", links: "YouTube & Spotify (beta)" };
  function draw() {
    const body = { profile: pHtml, jam: jHtml, links: lHtml }[tab]();
    dlg.innerHTML = `<div class="hubbar" role="tablist">${Object.keys(names).map(t => `<button role="tab" aria-selected="${t === tab}" class="${t === tab ? "" : "ghost"}" data-tab="${t}">${names[t]}</button>`).join("")}<button class="ghost" data-a="close">Close</button></div>${body}`;
  }
  function pHtml() {
    if (!auth) return `<p>Log in to keep your saved songs and playlists. Everyone can listen without an account.</p>
      <label>Username<input id="au" autocomplete="username"></label><label>Password (6+ characters)<input id="ap" type="password" autocomplete="current-password"></label>
      <label>Display name (new accounts only)<input id="an" autocomplete="nickname"></label>
      <div class="acts"><button data-a="signin">Log in</button><button class="ghost" data-a="signup">Create account</button></div>`;
    const opts = prof.playlists.map((p, i) => `<option value="${i}">${esc(p.name)}</option>`).join("");
    return `<p><b>Hi, ${esc(auth.name || "")}</b> <button class="ghost" data-a="logout">Log out</button></p>
      <h3>Saved</h3><ul>${prof.saved.map((it, i) => `<li><span>${esc(ent(it).t)}</span><button class="ghost" data-a="ps" data-i="${i}" aria-label="Play ${esc(ent(it).t)}">Play</button>${prof.playlists.length ? `<select data-add="${i}" aria-label="Add to playlist"><option value="">+ Playlist</option>${opts}</select>` : ""}<button class="ghost" data-a="rs" data-i="${i}" aria-label="Remove ${esc(ent(it).t)}">Remove</button></li>`).join("") || "<li>Tap the heart on any song to save it here.</li>"}</ul>
      <h3>Playlists</h3><label>New playlist name<input id="pn" maxlength="60"></label><button data-a="newpl">Create playlist</button>
      ${prof.playlists.map((p, pi) => `<h4>${esc(p.name)}</h4><div class="acts"><button data-a="pp" data-p="${pi}">Play all</button><button class="ghost" data-a="dp" data-p="${pi}">Delete playlist</button></div><ul>${p.items.map((it, ii) => `<li><span>${esc(ent(it).t)}</span><button class="ghost" data-a="ri" data-p="${pi}" data-i="${ii}" aria-label="Remove from playlist">Remove</button></li>`).join("")}</ul>`).join("")}`;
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

  dlg.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id && /^(au|ap|an)$/.test(e.target.id)) dlg.querySelector('[data-a="signin"]').click() });
  dlg.addEventListener("input", e => { if (e.target.id === "nj") { nudge = +e.target.value; localStorage.frzNudge = nudge; $("nv").textContent = nudge + " ms" } });
  dlg.addEventListener("change", e => {
    const i = e.target.dataset.add; if (i === undefined || e.target.value === "") return;
    const p = prof.playlists[+e.target.value]; p.items.push(prof.saved[+i]); saveProf(); toast("Added to " + p.name); draw();
  });
  dlg.addEventListener("click", async e => {
    const b = e.target.closest("[data-tab],[data-a]"); if (!b) return;
    if (b.dataset.tab) { tab = b.dataset.tab; return draw() }
    const k = b.dataset.a, i = +b.dataset.i, p = +b.dataset.p;
    if (k === "close") dlg.close();
    else if (k === "signin" || k === "signup") {
      b.disabled = true; b.textContent = "Please wait…";
      try { const u = $("au").value.trim().toLowerCase(), j = await api({ action: k, u, p: $("ap").value, n: $("an").value });
        if (j.admin) { sessionStorage.frzAdmin = JSON.stringify({ user: $("au").value.trim(), key: $("ap").value }); location.href = "/portal"; return }
        auth = { token: j.token, name: j.name, u }; prof = j.profile; keep(); mark(); draw() }
      catch (x) { toast(x.message); draw() }
    }
    else if (k === "logout") { auth = null; prof = { saved: [], playlists: [] }; localStorage.removeItem("frzAuth"); localStorage.removeItem("frzProf"); mark(); draw() }
    else if (k === "ps") playItems([prof.saved[i]]);
    else if (k === "rs") { prof.saved.splice(i, 1); saveProf(); draw() }
    else if (k === "newpl") { const n = $("pn").value.trim(); if (!n) return toast("Give the playlist a name."); prof.playlists.push({ id: Date.now().toString(36), name: n.slice(0, 60), items: [] }); saveProf(); draw() }
    else if (k === "pp") playItems(prof.playlists[p].items);
    else if (k === "dp") { if (b.textContent !== "Confirm delete") return b.textContent = "Confirm delete"; prof.playlists.splice(p, 1); saveProf(); draw() }
    else if (k === "ri") { prof.playlists[p].items.splice(i, 1); saveProf(); draw() }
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
  const badge = () => { jb.hidden = !jam; if (jam) jb.textContent = jam.id };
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

  loadProf(); mark();
})();
