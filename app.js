// FRZ Music front end. Pages: home, album, song, featured list, upload, policy.
const $ = id => document.getElementById(id), a = $("a"), view = $("view");
const LOGO = "/logo.jpg", enc = encodeURIComponent;
const safe = (f, d) => { try { return f() } catch { return d } };
let songs = [], albumsMeta = {}, collections = [], queue = [], cur = -1, added = 0, shuffle = false;
let pending = null, loaded = false, failed = false, lastSig = "", keepOn = true, wl = null, dragging = false;

// 404.html sends unknown paths here; put the real address back so the page can open it.
safe(() => { const r = sessionStorage.frzPath; if (r) { sessionStorage.removeItem("frzPath"); history.replaceState(null, "", r) } });

/* ---------- songs the visitor unlocked (kept on this browser if "Remember me" is ticked) ---------- */
const readOpen = () => Object.assign({}, safe(() => JSON.parse(sessionStorage.frzOpen || "{}"), {}), safe(() => JSON.parse(localStorage.frzOpen || "{}"), {}));
let opened = readOpen();
function saveOpen(id, song, remember) {
  opened[id] = song;
  safe(() => { const k = remember ? localStorage : sessionStorage, o = JSON.parse(k.frzOpen || "{}"); o[id] = song; k.frzOpen = JSON.stringify(o) });
}
function forget(id) {
  delete opened[id];
  for (const k of [safe(() => localStorage), safe(() => sessionStorage)]) if (k) safe(() => { const o = JSON.parse(k.frzOpen || "{}"); delete o[id]; k.frzOpen = JSON.stringify(o) });
}

/* ---------- helpers ---------- */
const I = {
  play: "M8 5v14l11-7z", pause: "M6 5h4v14H6zm8 0h4v14h-4z", next: "M6 5l10 7-10 7zM17 5h2v14h-2z", prev: "M18 5L8 12l10 7zM5 5h2v14H5z",
  shuffle: "M4 6h3l9 10h2v-3l4 4-4 4v-3h-3L6 8H4zm0 10h2l3-3 1.4 1.5L7 18H4zm9-7l2-3h3V3l4 4-4 4V8h-2l-1.6 2.5z",
  repeat: "M7 7h10v3l4-4-4-4v3H5v6h2zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2z",
  share: "M14 9V5l8 7-8 7v-4c-6 0-9 2-11 5 1-6 4-10 11-11z",
  queue: "M3 6h18v2H3zM3 11h18v2H3zM3 16h12v2H3z", qadd: "M3 6h14v2H3zM3 11h14v2H3zM3 16h8v2H3zM17 14h2v8h-2zM14 17h8v2h-8z",
  fs: "M5 5h5v2H7v3H5zm9 0h5v5h-2V7h-3zM5 14h2v3h3v2H5zm12 0h2v5h-5v-2h3z", fsx: "M8 5h2v5H5V8h3zm6 0h2v3h3v2h-5zM5 14h5v5H8v-3H5zm9 0h5v2h-3v3h-2z",
  close: "M7.4 8.6L12 13.2l4.6-4.6L19 10l-7 7-7-7z", qclose: "M6.4 5L12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z",
  lock: "M18 8h-1V6a5 5 0 0 0-10 0v2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2zM9 6a3 3 0 0 1 6 0v2H9z",
  pop: "M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2v-7h-2zM14 3v2h3.6l-9.8 9.8 1.4 1.4L19 6.4V10h2V3z"
};
I.x = I.qclose; // small cross used for "remove"
const icon = n => `<svg viewBox="0 0 24 24"><path d="${I[n]}"/></svg>`;
const hydrate = () => document.querySelectorAll("[data-c]").forEach(b => { if (I[b.dataset.c]) b.innerHTML = icon(b.dataset.c) });
hydrate();
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const slug = s => String(s).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "untitled";
const path = () => location.pathname.split("/").filter(Boolean).map(x => safe(() => decodeURIComponent(x), x));
const albumPath = s => "/albums/" + enc(s.albumSlug), link = s => albumPath(s) + "/" + enc(s.slug);
const driveId = u => (u.match(/\/d\/([\w-]+)/) || u.match(/[?&]id=([\w-]+)/) || u.match(/^([\w-]{20,})$/) || [])[1];
const img = (id, w = 600) => id && /^[\w-]+$/.test(id) ? `https://drive.google.com/thumbnail?id=${id}&sz=w${w}` : "";
const albumImg = (k, w) => img(songs.filter(s => s.albumSlug === k && s.albumCover).pop()?.albumCover, w);
const songImg = (s, w) => img(s.cover, w) || albumImg(s.albumSlug, w) || LOGO; // no cover set: the FRZ Music logo
const art = (u, t = "", c = "") => `<div class="art ${c}" style="background-image:url('${u || LOGO}'),url('${LOGO}')">${esc(t)}</div>`;
const full = s => opened[s.id] || s, locked = s => !full(s).driveId;
const albumName = k => albumsMeta[k]?.name || songs.find(s => s.albumSlug === k)?.album || k;
const time = s => isFinite(s) ? Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0") : "0:00";
const toast = m => { $("toast").textContent = m; clearTimeout(toast.t); toast.t = setTimeout(() => $("toast").textContent = "", 3500) };
const collSongs = id => { const c = collections.find(x => x.id === id); return c ? c.songIds.map(i => songs.find(s => s.id === i)).filter(Boolean) : [] };
const collImg = c => { const s = collSongs(c.id).find(x => !locked(x) && (x.cover || albumImg(x.albumSlug))); return s ? songImg(full(s)) : LOGO };

/* ---------- talking to the server ---------- */
async function post(body) {
  let r;
  try { r = await fetch(SCRIPT_URL, body ? { method: "POST", body: JSON.stringify(body) } : undefined) }
  catch { throw new Error("Can’t reach the server. Check your internet connection.") }
  let j;
  try { j = await r.json() } catch { throw new Error("The server sent an unexpected reply. Check the Apps Script deployment.") }
  if (j.error) throw new Error(j.error);
  return j;
}
// Same as post() but reports upload progress (fetch can't).
const send = (body, prog) => new Promise((ok, no) => {
  const x = new XMLHttpRequest();
  x.open("POST", SCRIPT_URL);
  x.upload.onprogress = e => e.lengthComputable && prog(e.loaded, e.total);
  x.upload.onload = () => prog(-1);
  x.onload = () => { let j; try { j = JSON.parse(x.responseText) } catch { return no(new Error("The server sent an unexpected reply. Check the Apps Script deployment.")) } j.error ? no(new Error(j.error)) : ok(j) };
  x.onerror = x.ontimeout = () => no(new Error("Upload failed. Check your internet connection and try again."));
  x.send(JSON.stringify(body));
});

function apply(j) {
  const sig = JSON.stringify([j.songs, j.albums, j.collections]), changed = sig !== lastSig || !loaded;
  lastSig = sig; loaded = true; failed = false;
  songs = j.songs || []; albumsMeta = Object.fromEntries((j.albums || []).map(x => [x.slug, x])); collections = j.collections || [];
  let dropped = false;
  for (const id in opened) if (!songs.some(s => s.id === id)) { forget(id); dropped = true }
  if (changed || dropped) { if (path()[0] === "upload" && $("upf")) albumHint(); else render() }
}
async function sync(first) {
  try { apply(await post()) }
  catch (e) { if (first || !loaded) { failed = true; render() } }
}

/* ---------- pages ---------- */
const rows = (list, showAlbum) => list.map(x => {
  const s = full(x), l = locked(x), on = queue[cur]?.id === s.id;
  return `<div class="song${on ? " on" : ""}" data-play="${esc(s.id)}" tabindex="0">${l ? art("", "🔒", "lock") : art(songImg(s))}<span><b>${l ? "Secret song" : esc(s.title)}</b><small>${l ? "Tap to unlock" : esc(s.artist) + (showAlbum ? " · " + esc(s.album) : "")}</small></span>`
    + (l ? "" : `<button class="ic" data-q="${esc(s.id)}" aria-label="Add to queue" title="Add to queue">${icon("qadd")}</button>`)
    + (opened[s.id] ? `<button class="ic" data-relock="${esc(s.id)}" aria-label="Lock again" title="Lock again">${icon("lock")}</button>` : "")
    + `<button class="ic" data-share="${esc(s.id)}" aria-label="Share" title="Share">${icon("share")}</button></div>`;
}).join("");
const hero = (u, title, sub, btns) => `<div class="hero">${art(u)}<div><h1>${esc(title)}</h1><p>${esc(sub)}</p><div class="acts">${btns}</div></div></div>`;
const notFound = m => view.innerHTML = `<div class="nf"><b>404</b><h1>Nothing here<em>.</em></h1><p>${esc(m)}</p><a class="btn" data-l href="/">Back to the music</a></div>`;
const eq = `<div class="eq" aria-hidden="true">${Array.from({ length: 24 }, (_, i) => `<i style="animation-delay:-${(i * 7 % 11) / 10}s"></i>`).join("")}</div>`;
const stage = (h, note, btn = "") => `<div class="stage"><div><h1>${h}<em>.</em></h1><p>${esc(note)}</p>${btn}${eq}</div><div class="logo-hero" role="img" aria-label="FRZ Music logo"></div></div>`;

function home() {
  const open = songs.filter(x => !locked(x)), r = open[Math.floor(Math.random() * open.length)];
  const albums = [...new Map(songs.map(s => [s.albumSlug, albumName(s.albumSlug)]))];
  view.innerHTML = stage("Turn it up", songs.length ? "Your songs, your albums, one tap away." : "Your stage is ready. Add the first song.",
    r ? `<button data-play="${esc(r.id)}">Play something</button>` : `<a class="btn" data-l href="/upload">Add a song</a>`)
    + (collections.length ? `<h2>Featured</h2><div class="grid">${collections.map(c => `<a data-l href="/featured/${enc(c.id)}">${art(collImg(c))}<b>${esc(c.name)}</b><small>${c.songIds.length} song${c.songIds.length > 1 ? "s" : ""}</small></a>`).join("")}</div>` : "")
    + (songs.length ? `<h2>Albums</h2><div class="grid">${albums.map(([k, n]) => `<a data-l href="/albums/${enc(k)}">${art(albumImg(k) || LOGO)}<b>${esc(n)}</b></a>`).join("")}</div><h2>All songs</h2>${rows([...songs].reverse(), true)}` : "");
}
function albumPage(p) {
  const list = songs.filter(s => s.albumSlug === p[1]), one = p[2] && list.find(s => s.slug === p[2]);
  if (!list.length || (p[2] && !one)) return notFound("This song or album isn’t here. It may have been removed, or it is still waiting for approval.");
  const name = albumName(p[1]);
  if (one) {
    const s = full(one), l = locked(one);
    view.innerHTML = hero(l ? "" : songImg(s), l ? "Secret song" : s.title, l ? "Locked with a password" : s.artist,
      `<button data-play="${esc(s.id)}">${l ? "Unlock" : "Play song"}</button><a class="btn ghost" data-l href="${albumPath(s)}">Open album</a>${opened[s.id] ? `<button class="ghost" data-relock="${esc(s.id)}">Lock again</button>` : ""}`) + rows([one]);
    if (!queue[cur]) document.title = (l ? "Secret song" : s.title) + " | FRZ Music";
  } else {
    const first = list.find(s => !locked(s)) || list[0];
    view.innerHTML = hero(albumImg(p[1]) || LOGO, name, list.length + (list.length > 1 ? " songs" : " song") + (albumsMeta[p[1]]?.protected ? " · 🔒 only its creator can add songs" : ""),
      `<button data-play="${esc(first.id)}">Play album</button><button class="ghost" data-copy="${albumPath(list[0])}">Share album</button><a class="btn ghost" data-l href="/upload?album=${enc(name)}">Add a song</a>`) + rows(list);
    if (!queue[cur]) document.title = name + " | FRZ Music";
  }
}
function featuredPage(p) {
  const c = collections.find(x => x.id === p[1]), list = c ? collSongs(c.id) : [];
  if (!c || !list.length) return notFound("That featured list isn’t here any more.");
  const first = list.find(s => !locked(s)) || list[0];
  view.innerHTML = hero(collImg(c), c.name, (c.desc ? c.desc + " · " : "") + list.length + " songs", `<button data-play="${esc(first.id)}">Play all</button><button class="ghost" data-copy="/featured/${enc(c.id)}">Share</button>`) + rows(list, true);
  if (!queue[cur]) document.title = c.name + " | FRZ Music";
}
function policyPage() {
  view.innerHTML = `<div class="policy"><h1>Policy<em>.</em></h1>
  <p class="lead">How FRZ Music is run, and where to take a complaint.</p>
  <div class="callout"><b>FRZ ecosystem.</b> This platform works under the FRZ ecosystem and follows the FRZ Generations user policy. It uses the same unified complaint system.</div>
  <h3>Removing content</h3>
  <p>To have content removed, raise a ticket in the complaints portal at <a class="link" href="https://frzcare.netlify.app/complaints" target="_blank" rel="noopener">frzcare.netlify.app/complaints</a>.</p>
  <h3>Who manages the music</h3>
  <p>The music here is managed by FRZ CM, the CEO of FRZ Generations. For complaints, please report them to the CEO directly at <a class="link" href="https://ceo.frz.dpdns.org" target="_blank" rel="noopener">ceo.frz.dpdns.org</a>. For other complaints and policies, visit <a class="link" href="https://frzcare.netlify.app" target="_blank" rel="noopener">frzcare.netlify.app</a>.</p>
  <h3>Uploading</h3>
  <ul><li>Upload only music you own or have the right to share. Uploads may be reviewed before they appear, and may be removed.</li>
  <li><b>Albums.</b> Songs uploaded with the same album name join the same album. The person who creates an album can protect it with a password. Nobody can add songs to a protected album without that password.</li>
  <li><b>Locked songs.</b> An uploader can lock a song with a password. People who know the password can unlock it, and can choose to stay unlocked on their browser until they lock it again.</li></ul>
  <p class="copy" style="color:var(--dim)">© 2026 FRZ Music. Copyrighted to FRZ Music.</p></div>`;
}

/* ---------- upload page ---------- */
const AUDIO = { mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav", flac: "audio/flac", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", weba: "audio/webm", wma: "audio/x-ms-wma" };
const audioType = f => f.type || AUDIO[(f.name.split(".").pop() || "").toLowerCase()] || "";
const mb = x => (x / 1048576).toFixed(1);
const readB64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(",")[1]); r.onerror = no; r.readAsDataURL(f) });
const shrink = async f => {
  if (!f) return "";
  try {
    const b = await createImageBitmap(f), m = Math.min(b.width, b.height), c = document.createElement("canvas");
    c.width = c.height = 600;
    c.getContext("2d").drawImage(b, (b.width - m) / 2, (b.height - m) / 2, m, m, 0, 0, 600, 600);
    return c.toDataURL("image/jpeg", .82).split(",")[1];
  } catch { throw new Error("A cover image couldn’t be read. Try a JPG or PNG.") }
};
function albumHint() {
  const h = $("ahint"); if (!h) return;
  const name = $("album").value.trim(), pw = $("apw");
  if (!name) { h.hidden = true; pw.hidden = true; return }
  const k = slug(name), m = albumsMeta[k], has = !!m || songs.some(s => s.albumSlug === k), prot = !!(m && m.protected);
  h.hidden = false;
  if (!has) { h.className = "hint info"; h.textContent = "New album. Optional: set an album password below, so only people with it can add songs to this album."; pw.hidden = false; pw.placeholder = "Album password (optional)" }
  else if (!prot) { h.className = "hint info"; h.textContent = "This album name already exists. You can add files as per the creator’s restrictions. Your song will join this album."; pw.hidden = true; pw.value = "" }
  else { h.className = "hint warn"; h.textContent = "This album is protected by a password, so you cannot add files to it without the password set by its creator."; pw.hidden = false; pw.placeholder = "Album password (from its creator)" }
}
function upload() {
  const names = [...new Map([...songs.map(s => [s.albumSlug, albumName(s.albumSlug)]), ...Object.values(albumsMeta).map(m => [m.slug, m.name])]).values()];
  view.innerHTML = `<h1>Add a song<em>.</em></h1><p class="lead">Upload an audio file or paste a public Google Drive link. Name an existing album to add your song to it.</p>
  <form id="upf" novalidate>
   <div class="card"><h4><span>1</span>Song file <em>up to 25 MB</em></h4>
    <label class="drop" id="drop" for="file"><b id="dname">Drop an audio file here, or tap to choose</b><small id="dsize">MP3, M4A, WAV, FLAC, OGG</small></label>
    <input id="file" type="file" accept="audio/*,.mp3,.m4a,.wav,.flac,.ogg,.aac,.opus" hidden>
    <input id="url" placeholder="Or paste a public Google Drive link" autocomplete="off"></div>
   <div class="card"><h4><span>2</span>Details</h4>
    <input id="title" placeholder="Song title" maxlength="100"><input id="artist" placeholder="Author / artist" maxlength="100">
    <input id="album" list="albumlist" placeholder="Album name" maxlength="100" autocomplete="off"><datalist id="albumlist">${names.map(n => `<option value="${esc(n)}">`).join("")}</datalist>
    <p id="ahint" class="hint" hidden></p><input id="apw" type="password" hidden autocomplete="off"></div>
   <div class="card"><h4><span>3</span>Covers <em>optional</em></h4><div class="two">
    <label class="pick"><img id="p1" src="${LOGO}" alt=""><span>Song cover<small>Tap to choose</small></span><input id="cover" type="file" accept="image/*" hidden></label>
    <label class="pick"><img id="p2" src="${LOGO}" alt=""><span>Album cover<small>Tap to choose</small></span><input id="acover" type="file" accept="image/*" hidden></label></div></div>
   <div class="card"><h4><span>4</span>Privacy <em>optional</em></h4><input id="secret" type="password" placeholder="Song password (leave empty for a public song)" autocomplete="off"></div>
   <div id="prg" hidden><div class="bar" id="barwrap"><i id="bar"></i></div><p id="ptxt" role="status"></p></div>
   <button id="add" type="submit">Add song</button><p id="msg" role="status"></p></form>`;
  const v = i => $(i).value.trim(), say = (m, k = "") => { $("msg").className = k; $("msg").textContent = m };
  const show = f => { $("dname").textContent = f ? f.name : "Drop an audio file here, or tap to choose"; $("dsize").textContent = f ? mb(f.size) + " MB" : "MP3, M4A, WAV, FLAC, OGG";
    if (f && !v("title")) $("title").value = f.name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ") };
  $("file").onchange = () => show($("file").files[0]);
  const drop = $("drop");
  ["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over") }));
  ["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("over") }));
  drop.addEventListener("drop", e => { const f = e.dataTransfer.files[0]; if (f) { try { $("file").files = e.dataTransfer.files } catch {} show(f) } });
  for (const [inp, pv] of [["cover", "p1"], ["acover", "p2"]]) $(inp).onchange = () => { const f = $(inp).files[0]; $(pv).src = f ? URL.createObjectURL(f) : LOGO };
  $("album").oninput = albumHint;
  const q = new URLSearchParams(location.search).get("album"); if (q) $("album").value = q;
  albumHint();

  $("upf").onsubmit = async e => {
    e.preventDefault();
    const f = $("file").files[0], id = driveId(v("url")), type = f ? audioType(f) : "";
    say("");
    if (!f && !id) return say("Choose a song file or paste a Google Drive link.", "bad");
    if (!v("title") || !v("artist") || !v("album")) return say("Fill in the title, artist and album.", "bad");
    if (f && !/^audio\//.test(type)) return say("That doesn’t look like an audio file.", "bad");
    if (f && f.size > 25 * 1048576) return say("That file is over 25 MB. Compress it and try again.", "bad");
    const k = slug(v("album")), prot = albumsMeta[k]?.protected;
    if (prot && !$("apw").value) return say("This album is protected by a password, so you cannot add files to it without the password set by its creator.", "bad");
    $("add").disabled = true; $("prg").hidden = false;
    const bar = $("bar"), wrap = $("barwrap"), ptxt = $("ptxt");
    wrap.classList.add("ind"); bar.style.width = ""; ptxt.textContent = "Getting your files ready…";
    try {
      const body = { action: "add", password: $("secret").value, albumPassword: $("apw").hidden ? "" : $("apw").value,
        file: f ? { type, data: await readB64(f) } : null, cover: await shrink($("cover").files[0]), albumCover: await shrink($("acover").files[0]),
        song: { driveId: id, title: v("title"), artist: v("artist"), album: v("album") } };
      if (f) { wrap.classList.remove("ind"); bar.style.width = "0"; ptxt.textContent = "Uploading 0%" } else ptxt.textContent = "Saving…";
      const j = await send(body, (l, t) => {
        if (l < 0) { wrap.classList.add("ind"); bar.style.width = ""; ptxt.textContent = "Uploaded. Finishing up on Google Drive…"; return }
        const pc = Math.min(100, Math.round(l / t * 100)); bar.style.width = pc + "%"; ptxt.textContent = `Uploading ${pc}% · ${mb(l)} of ${mb(t)} MB`;
      });
      wrap.classList.remove("ind"); bar.style.width = "100%"; ptxt.textContent = "Done";
      apply(j);
      $("msg").className = "ok";
      $("msg").innerHTML = j.pending ? "Sent! Your song appears once the site owner approves it." : `Added! <a class="link" data-l href="${link(j.added)}">Open your song</a>`;
      $("upf").reset(); $("p1").src = $("p2").src = LOGO; show(null); albumHint();
    } catch (err) { wrap.classList.remove("ind"); $("prg").hidden = true; say(err.message, "bad") }
    $("add").disabled = false;
  };
}

/* ---------- router ---------- */
function foot() {
  const n = Object.keys(opened).length, r = $("remembered");
  r.hidden = !n; r.innerHTML = n ? `${n} locked song${n > 1 ? "s are" : " is"} unlocked on this browser. <button class="linkbtn" data-c="lockall">Lock ${n > 1 ? "them" : "it"} again</button>` : "";
}
function render() {
  const p = path(), h = p[0] || "";
  if (h === "admin" || h === "portal") return location.replace("/portal.html");
  if (!queue[cur]) { const u = h === "albums" && p[1] && albumImg(p[1]); $("bg").style.backgroundImage = u ? `url('${u}')` : "" }
  if (!queue[cur]) document.title = h === "policy" ? "Policy | FRZ Music" : h === "upload" ? "Upload | FRZ Music" : "FRZ Music";
  foot();
  if (h === "policy") return policyPage();
  if (failed) return view.innerHTML = stage("Offline", "Couldn’t load songs. Check config.js and the Apps Script deployment.", `<button data-c="retry">Try again</button>`);
  if (!loaded) return view.innerHTML = stage("Loading", "Getting the songs ready…");
  if (h === "upload") return upload();
  if (h === "albums" && p[1]) return albumPage(p);
  if (h === "featured" && p[1]) return featuredPage(p);
  if (p.length && h !== "albums") return notFound("That page doesn’t exist. Maybe the link has a typo.");
  home();
}

/* ---------- unlock ---------- */
function ask(s) { pending = s; $("pw").value = ""; $("dlg").showModal() }
$("cancel").onclick = () => $("dlg").close();
$("pw").onkeydown = e => { if (e.key === "Enter") $("unlock").click() };
$("unlock").onclick = async () => {
  const b = $("unlock"), id = pending.id; b.disabled = true;
  try {
    const j = await post({ action: "unlock", id, password: $("pw").value });
    saveOpen(id, j.song, $("rem").checked);
    $("dlg").close(); render(); play(id);
  } catch (e) { toast(e.message) }
  b.disabled = false;
};
function relock(id) {
  forget(id);
  for (let i = queue.length - 1; i >= 0; i--) if (queue[i].id === id) removeQ(i);
  toast("Locked again"); render();
}

/* ---------- playing and the queue ---------- */
function ctxList() {
  const p = path();
  if (p[0] === "albums" && p[1]) return songs.filter(x => x.albumSlug === p[1]);
  if (p[0] === "featured" && p[1]) return collSongs(p[1]);
  return [...songs].reverse();
}
function play(id) {
  const s = songs.find(x => x.id === id); if (!s) return;
  if (locked(s)) return ask(s);
  queue = ctxList().filter(x => !locked(x)).map(full); added = 0;
  cur = queue.findIndex(x => x.id === id);
  if (cur < 0) { queue = [full(s)]; cur = 0 }
  start();
}
function addQueue(id) {
  const s = songs.find(x => x.id === id); if (!s) return;
  if (locked(s)) return ask(s);
  if (cur < 0 || !queue.length) { queue = [full(s)]; cur = 0; added = 0; return start() }
  queue.splice(cur + 1 + added, 0, full(s)); added++;
  toast("Added to queue"); renderQueue();
}
function removeQ(i) {
  if (i < 0 || i >= queue.length) return;
  if (i === cur) {
    if (queue.length === 1) {
      queue = []; cur = -1; added = 0; a.pause(); a.removeAttribute("src"); a.load();
      $("mini").hidden = true; $("qp").hidden = true; closeFull(); document.body.classList.remove("playing"); document.title = "FRZ Music"; return;
    }
    queue.splice(i, 1); if (added > 0) added--; if (cur >= queue.length) cur = 0; start(); return;
  }
  queue.splice(i, 1);
  if (i < cur) cur--; else if (i <= cur + added) added--;
  renderQueue();
}
function renderQueue() {
  const el = $("qlist"); if ($("qp").hidden) return;
  if (!queue.length) return el.innerHTML = `<p>Nothing is queued yet. Tap the + on a song to add it.</p>`;
  const item = (s, i, now) => `<div class="song${now ? " on" : ""}" data-qjump="${i}" tabindex="0">${art(songImg(s))}<span><b>${esc(s.title)}</b><small>${esc(s.artist)}</small></span>${now ? "" : `<button class="ic" data-qrm="${i}" aria-label="Remove from queue" title="Remove">${icon("x")}</button>`}</div>`;
  const rest = queue.map((s, i) => [s, i]).filter(([, i]) => i > cur), add = rest.slice(0, added), next = rest.slice(added);
  el.innerHTML = `<h2>Now playing</h2>${item(queue[cur], cur, true)}`
    + (add.length ? `<h2>Added to queue</h2>${add.map(([s, i]) => item(s, i)).join("")}` : "")
    + (next.length ? `<h2>Next up</h2>${next.map(([s, i]) => item(s, i)).join("")}` : "")
    + (!rest.length ? `<p>That’s the last song. Add more with the + button.</p>` : "");
}
function start() {
  const s = queue[cur]; if (!s) return;
  const u = songImg(s, 1000);
  a.src = `https://www.googleapis.com/drive/v3/files/${s.driveId}?alt=media&key=${API_KEY}`; a.play().catch(() => {});
  $("mini").hidden = false;
  $("now").innerHTML = `<b>${esc(s.title)}</b><small>${esc(s.artist)}</small>`;
  $("fname").innerHTML = `<h2>${esc(s.title)}</h2><small>${esc(s.artist)} · ${esc(s.album)}</small>`;
  for (const i of ["mart", "fart", "dlabel"]) $(i).style.backgroundImage = `url('${u}'),url('${LOGO}')`; // logo shows if the cover fails to load
  $("bg").style.backgroundImage = `url('${u}')`; $("full").style.setProperty("--art", `url('${u}')`);
  if ("mediaSession" in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: s.title, artist: s.artist, album: s.album, artwork: [{ src: new URL(u, location.href).href, sizes: "512x512" }] });
  document.title = s.title + " | FRZ Music";
  document.querySelectorAll(".song[data-play]").forEach(r => r.classList.toggle("on", r.dataset.play === s.id));
  renderQueue();
}
function step(n) {
  if (!queue.length) return;
  let i;
  if (n > 0 && added > 0) { i = cur + 1; added-- }
  else if (shuffle && queue.length > 1 && n > 0) { do i = Math.floor(Math.random() * queue.length); while (i === cur); added = 0 }
  else { i = (cur + n + queue.length) % queue.length; if (n < 0) added = 0 }
  cur = i; start();
}

/* ---------- full screen player, queue panel, screen wake lock ---------- */
async function awake() {
  const want = keepOn && !$("full").hidden && !a.paused && "wakeLock" in navigator;
  if (want && !wl) { try { wl = await navigator.wakeLock.request("screen"); wl.addEventListener("release", () => { wl = null }) } catch {} }
  else if (!want && wl) { wl.release().catch(() => {}); wl = null }
  const b = $("awake"); b.hidden = !("wakeLock" in navigator); b.classList.toggle("on", keepOn); b.textContent = keepOn ? "Screen stays on while playing" : "Let the screen sleep";
}
function openFull() { if (!queue[cur]) return; $("full").hidden = false; document.body.style.overflow = "hidden"; awake() }
function closeFull() { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); $("full").hidden = true; document.body.style.overflow = ""; awake() }
$("fsb").hidden = !document.fullscreenEnabled;
document.addEventListener("fullscreenchange", () => { $("fsb").innerHTML = icon(document.fullscreenElement ? "fsx" : "fs") });
document.addEventListener("visibilitychange", () => { if (!document.hidden) { awake(); sync() } });

const ctl = {
  pp: () => a.paused ? a.play() : a.pause(),
  prev: () => { if (a.currentTime > 3) a.currentTime = 0; else step(-1) },
  next: () => step(1),
  open: openFull, close: closeFull,
  fs: () => { if (document.fullscreenElement) document.exitFullscreen(); else (document.documentElement.requestFullscreen?.() ?? Promise.reject()).catch(() => toast("Full screen isn’t available here")) },
  awake: () => { keepOn = !keepOn; awake() },
  queue: () => { $("qp").hidden = !$("qp").hidden; renderQueue() },
  qclose: () => { $("qp").hidden = true },
  shuffle: b => b.classList.toggle("on-btn", shuffle = !shuffle),
  repeat: b => b.classList.toggle("on-btn", a.loop = !a.loop),
  retry: () => { failed = false; render(); sync(true) },
  lockall: () => { const ids = Object.keys(opened); ids.forEach(forget); for (let i = queue.length - 1; i >= 0; i--) if (ids.includes(queue[i].id)) removeQ(i); toast("Locked again"); render() },
  pop: () => toast("Pop-out isn’t available in this browser")
};

a.onended = () => step(1);
a.onplay = a.onpause = () => {
  document.querySelectorAll('[data-c="pp"]').forEach(b => b.innerHTML = icon(a.paused ? "play" : "pause"));
  document.body.classList.toggle("playing", !a.paused);
  if ("mediaSession" in navigator) navigator.mediaSession.playbackState = a.paused ? "paused" : "playing";
  awake();
};
a.ontimeupdate = () => {
  const p = a.currentTime / a.duration * 100 || 0;
  $("t").textContent = time(a.currentTime); $("d").textContent = time(a.duration);
  if (!dragging) $("seek").value = p; $("prog").style.width = p + "%";
  if ("mediaSession" in navigator && isFinite(a.duration) && a.duration > 0) safe(() => navigator.mediaSession.setPositionState({ duration: a.duration, position: Math.min(a.currentTime, a.duration), playbackRate: a.playbackRate || 1 }));
};
a.onerror = () => toast("Can’t play this song. Check the file’s Drive sharing and the API key.");
$("seek").onpointerdown = () => dragging = true;
$("seek").onchange = () => dragging = false;
addEventListener("pointerup", () => dragging = false);
$("seek").oninput = e => { if (a.duration) a.currentTime = e.target.value / 100 * a.duration };
if ("mediaSession" in navigator) {
  const h = { play: () => a.play(), pause: () => a.pause(), previoustrack: () => step(-1), nexttrack: () => step(1), seekto: d => a.currentTime = d.seekTime };
  for (const k in h) safe(() => navigator.mediaSession.setActionHandler(k, h[k]));
}

/* ---------- sharing and clicks ---------- */
async function copy(p) {
  const url = location.origin + p;
  if (navigator.share) return navigator.share({ title: "FRZ Music", url }).catch(() => {});
  try { await navigator.clipboard.writeText(url); toast("Link copied") } catch { toast(url) }
}
document.onclick = e => {
  const t = e.target.closest("[data-c],[data-share],[data-l],[data-play],[data-copy],[data-q],[data-relock],[data-qjump],[data-qrm],[data-qclear]"); if (!t) return;
  const d = t.dataset;
  if (d.c) ctl[d.c]?.(t);
  else if (d.q) addQueue(d.q);
  else if (d.relock) relock(d.relock);
  else if (d.qrm) removeQ(+d.qrm);
  else if (d.qjump) { cur = +d.qjump; added = 0; start() }
  else if ("qclear" in d) { queue.splice(cur + 1); added = 0; renderQueue() }
  else if (d.share) { const s = songs.find(x => x.id === d.share); if (s) copy(link(s)) }
  else if ("l" in d) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault(); history.pushState(null, "", t.getAttribute("href")); render(); scrollTo(0, 0);
  }
  else if (d.play) play(d.play);
  else if (d.copy) copy(d.copy);
};
document.onkeydown = e => {
  const d = e.target.dataset || {};
  if (e.key === "Enter") { if (d.play) play(d.play); else if (d.qjump) { cur = +d.qjump; added = 0; start() } else if (d.c === "open") openFull() }
  if (e.key === "Escape") { if (!$("qp").hidden) $("qp").hidden = true; else if (!$("full").hidden) closeFull() }
  if (e.code === "Space" && queue[cur] && !/^(INPUT|TEXTAREA|BUTTON|SELECT|A)$/.test(e.target.tagName)) { e.preventDefault(); ctl.pp() }
};
onpopstate = render;
addEventListener("storage", e => { if (e.key === "frzOpen") { opened = readOpen(); if (path()[0] !== "upload") render() } });
setInterval(() => { if (!document.hidden) sync() }, 60000);
render(); sync(true);
