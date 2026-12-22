// FRZ Music owner portal. Separate login. Every action is checked again on the server.
const $ = id => document.getElementById(id), app = $("app");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const safe = (f, d) => { try { return f() } catch { return d } };
const toast = m => { $("toast").textContent = m; clearTimeout(toast.t); toast.t = setTimeout(() => $("toast").textContent = "", 3500) };
let auth = safe(() => JSON.parse(sessionStorage.frzAdmin || "null"), null);
let data = { songs: [], albums: [], collections: [] }, tab = "songs", filter = "all", q = "", editing = null, confirmId = "", timer = 0;

async function call(action, extra = {}) {
  let r;
  try { r = await fetch(SCRIPT_URL, { method: "POST", body: JSON.stringify(Object.assign({ action }, auth, extra)) }) }
  catch { throw new Error("Can’t reach the server. Check your internet connection.") }
  let j;
  try { j = await r.json() } catch { throw new Error("The server sent an unexpected reply. Check the Apps Script deployment.") }
  if (j.error) { if (/admin login/i.test(j.error)) logout(); throw new Error(j.error) }
  return j;
}
function logout() { auth = null; sessionStorage.removeItem("frzAdmin"); clearInterval(timer); loginView() }
const ask = (text, ph) => new Promise(ok => {
  $("dtext").textContent = text; $("dpw").value = ""; $("dpw").placeholder = ph || "Password"; $("dlg").showModal();
  const done = v => { $("dlg").close(); $("dok").onclick = $("dno").onclick = null; ok(v) };
  $("dok").onclick = () => done($("dpw").value); $("dno").onclick = () => done(null);
  $("dpw").onkeydown = e => { if (e.key === "Enter") $("dok").click() };
});

function loginView(msg = "") {
  app.innerHTML = `<div class="login"><div class="brand" style="margin-bottom:18px"><img src="/logo.jpg" alt=""><b>FRZ <span>Music</span></b></div>
  <div class="card"><h1>Owner portal<em>.</em></h1><p class="lead">Sign in to manage songs, albums and featured lists.</p>
  <form id="lf"><input id="u" placeholder="Username" autocomplete="username" required><input id="p" type="password" placeholder="Password" autocomplete="current-password" required>
  <p id="lm" class="${msg ? "bad" : ""}" style="color:#ff9aa5;margin:8px 0">${esc(msg)}</p><button id="lb" style="width:100%">Sign in</button></form></div>
  <p style="text-align:center"><a class="link" href="/">Back to FRZ Music</a></p></div>`;
  $("lf").onsubmit = async e => {
    e.preventDefault(); $("lb").disabled = true;
    auth = { user: $("u").value.trim(), key: $("p").value };
    try { data = await call("login"); sessionStorage.frzAdmin = JSON.stringify(auth); portal() }
    catch (err) { auth = null; $("lm").textContent = err.message; $("lb").disabled = false }
  };
}

const pendingCount = () => data.songs.filter(s => s.pending).length;
function portal() {
  clearInterval(timer); timer = setInterval(() => { if (!document.hidden && !editing && !$("dlg").open) refresh(true) }, 30000);
  draw();
}
async function refresh(quiet) {
  try { data = await call("list"); draw() } catch (e) { if (!quiet) toast(e.message) }
}
async function act(action, extra, okMsg) {
  try { data = await call(action, extra); confirmId = ""; if (okMsg) toast(okMsg); draw() } catch (e) { toast(e.message) }
}

function draw() {
  const n = pendingCount();
  app.innerHTML = `<div class="ptop"><div class="brand"><img src="/logo.jpg" alt=""><b>FRZ <span>Music</span> · Owner</b></div>
    <div class="tools"><button class="ghost" data-a="refresh">Refresh</button><a class="btn ghost" href="/">View site</a><button class="ghost" data-a="logout">Sign out</button></div></div>
  <div class="tabs">${[["tray", "Contributions"], ["songs", "Songs"], ["albums", "Albums"], ["featured", "Featured"]].map(([k, l]) => `<button class="${tab === k ? "on" : ""}" data-tab="${k}">${l}${(k === "songs" ? n : k === "tray" ? (data.tray || []).length : 0) ? `<i>${k === "songs" ? n : data.tray.length}</i>` : ""}</button>`).join("")}</div>
  <div id="pane">${tab === "songs" ? songsPane() : tab === "albums" ? albumsPane() : tab === "tray" ? trayPane() : featuredPane()}</div>`;
  const s = $("search"); if (s) { s.oninput = () => { q = s.value; const pane = $("rows"); if (pane) pane.innerHTML = songRows() } }
}

/* ---- contribution tray ---- */
function trayPane() {
  const t = data.tray || [];
  if (!t.length) return `<p class="empty">Nothing waiting. Songs and playlists that members contribute appear here.</p>`;
  return t.map(x => `<div class="prow"><div class="info"><b>${x.kind === "playlist" ? "Playlist" : "Song"}: ${esc(x.kind === "playlist" ? x.album : x.songs[0].title)}</b>
    <small>By ${esc(x.ownerName)} · album “${esc(x.album)}” · ${x.songs.length} song${x.songs.length > 1 ? "s" : ""}</small>
    ${x.songs.map(s => `<small><a href="https://drive.google.com/file/d/${esc(s.driveId)}/view" target="_blank" rel="noopener">Listen: ${esc(s.title)}</a></small>`).join("")}</div>
    <div class="acts"><button data-a="trayApprove" data-id="${esc(x.key)}">Approve</button><button class="danger" data-a="trayReject" data-id="${esc(x.key)}">${confirmId === "t" + x.key ? "Confirm reject" : "Reject"}</button></div></div>`).join("");
}

/* ---- songs ---- */
function songRows() {
  const t = q.trim().toLowerCase();
  const list = data.songs.filter(s => (filter === "all" || (filter === "pending" && s.pending) || (filter === "locked" && s.locked)) && (!t || [s.title, s.artist, s.album].join(" ").toLowerCase().includes(t))).reverse();
  if (!list.length) return `<p class="empty">No songs here.</p>`;
  return list.map(s => `<div class="prow"><div class="info"><b>${esc(s.title)}</b><small>${esc(s.artist)} · ${esc(s.album)}</small>
    ${s.pending ? `<span class="badge b-pend">WAITING</span>` : ""}${s.locked ? `<span class="badge b-lock">RESTRICTED</span>` : ""}</div>
    <div class="acts">${s.pending ? `<button data-a="approve" data-id="${esc(s.id)}">Approve</button>` : ""}
    <a class="btn ghost" href="https://drive.google.com/file/d/${esc(s.driveId)}/view" target="_blank" rel="noopener">Listen</a>
    ${s.locked ? `<button class="ghost" data-a="unrestrict" data-id="${esc(s.id)}">Remove restriction</button>` : `<button class="ghost" data-a="restrict" data-id="${esc(s.id)}">Restrict</button>`}
    <button class="danger" data-a="delete" data-id="${esc(s.id)}">${confirmId === "s" + s.id ? "Confirm delete" : "Delete"}</button></div></div>`).join("");
}
function songsPane() {
  return `<div class="tools"><input id="search" type="search" placeholder="Search songs, artists, albums" value="${esc(q)}">
  <div class="chips">${[["all", "All"], ["pending", "Waiting"], ["locked", "Restricted"]].map(([k, l]) => `<button class="${filter === k ? "" : "ghost"}" data-filter="${k}">${l}</button>`).join("")}</div></div>
  <div id="rows">${songRows()}</div>`;
}

/* ---- albums ---- */
function albumsPane() {
  if (!data.albums.length) return `<p class="empty">No albums yet.</p>`;
  return data.albums.map(al => `<div class="prow"><div class="info"><b>${esc(al.name)}</b><small>${al.count} song${al.count === 1 ? "" : "s"}${al.pending ? ` · ${al.pending} waiting` : ""}</small>
    ${al.protected ? `<span class="badge b-lock">UPLOAD PASSWORD</span>` : ""}</div>
    <div class="acts"><a class="btn ghost" href="/albums/${encodeURIComponent(al.slug)}" target="_blank" rel="noopener">Open</a>
    ${al.protected ? `<button class="ghost" data-a="clearAlbumLock" data-slug="${esc(al.slug)}">Remove album password</button>` : `<button class="ghost" data-a="setAlbumLock" data-slug="${esc(al.slug)}">Set album password</button>`}
    <button class="danger" data-a="deleteAlbum" data-slug="${esc(al.slug)}">${confirmId === "a" + al.slug ? "Confirm: delete album" : "Delete album"}</button></div></div>`).join("");
}

/* ---- featured (common albums made from songs of any album) ---- */
function featuredPane() {
  if (editing) {
    const e = editing, t = (e.find || "").toLowerCase();
    const list = data.songs.filter(s => !s.pending && (!t || [s.title, s.artist, s.album].join(" ").toLowerCase().includes(t)));
    return `<div class="card editor"><h4>${e.id ? "Edit featured album" : "New featured album"}</h4>
    <input id="cn" placeholder="Name, for example Best of 2026" maxlength="100" value="${esc(e.name)}"><input id="cd" placeholder="Short description (optional)" maxlength="200" value="${esc(e.desc)}">
    <input id="cf" type="search" placeholder="Find songs to add" value="${esc(e.find || "")}">
    <div class="pickl">${list.length ? list.map(s => `<label><input type="checkbox" data-pick="${esc(s.id)}" ${e.songIds.includes(s.id) ? "checked" : ""}>${esc(s.title)}<small>${esc(s.artist)} · ${esc(s.album)}</small></label>`).join("") : `<p class="empty">No songs match.</p>`}</div>
    <small>${e.songIds.length} selected</small>
    <div class="dact"><button data-a="saveColl">Save</button><button class="ghost" data-a="cancelColl">Cancel</button></div></div>`;
  }
  return `<div class="tools"><p class="lead" style="margin:0;flex:1">Featured albums show on the home page and can mix songs from any album.</p><button data-a="newColl">New featured album</button></div>`
    + (data.collections.length ? data.collections.map(c => `<div class="prow"><div class="info"><b>${esc(c.name)}</b><small>${c.songIds.length} songs${c.desc ? " · " + esc(c.desc) : ""}</small></div>
      <div class="acts"><a class="btn ghost" href="/featured/${encodeURIComponent(c.id)}" target="_blank" rel="noopener">Open</a><button class="ghost" data-a="editColl" data-id="${esc(c.id)}">Edit</button>
      <button class="danger" data-a="deleteCollection" data-id="${esc(c.id)}">${confirmId === "c" + c.id ? "Confirm delete" : "Delete"}</button></div></div>`).join("") : `<p class="empty">No featured albums yet.</p>`);
}

/* ---- clicks ---- */
const twice = (key, fn) => { if (confirmId === key) return fn(); confirmId = key; draw(); clearTimeout(twice.t); twice.t = setTimeout(() => { if (confirmId === key) { confirmId = ""; draw() } }, 4000) };
app.addEventListener("input", e => {
  if (!editing) return;
  if (e.target.id === "cn") editing.name = e.target.value;
  if (e.target.id === "cd") editing.desc = e.target.value;
  if (e.target.id === "cf") { editing.find = e.target.value; const keep = e.target.selectionStart; draw(); const f = $("cf"); f.focus(); f.setSelectionRange(keep, keep) }
});
app.addEventListener("change", e => {
  const id = e.target.dataset.pick; if (!id || !editing) return;
  editing.songIds = e.target.checked ? [...editing.songIds, id] : editing.songIds.filter(x => x !== id);
  const small = app.querySelector(".editor > small"); if (small) small.textContent = editing.songIds.length + " selected";
});
app.addEventListener("click", async e => {
  const t = e.target.closest("[data-a],[data-tab],[data-filter]"); if (!t) return;
  const d = t.dataset;
  if (d.tab) { tab = d.tab; editing = null; confirmId = ""; return draw() }
  if (d.filter) { filter = d.filter; return draw() }
  switch (d.a) {
    case "refresh": return refresh();
    case "logout": return logout();
    case "trayApprove": return act("trayApprove", { key: d.id }, "Approved. It is in the main library now.");
    case "trayReject": return twice("t" + d.id, () => act("trayReject", { key: d.id }, "Rejected. The member can see that it was not accepted."));
    case "approve": return act("approve", { id: d.id }, "Approved. It is live now.");
    case "unrestrict": return act("unrestrict", { id: d.id }, "Restriction removed.");
    case "restrict": { const pw = await ask("Set a password for this song. Listeners will need it to unlock the song.", "New song password"); if (pw) act("restrict", { id: d.id, password: pw }, "Song restricted."); return }
    case "delete": return twice("s" + d.id, () => act("delete", { id: d.id }, "Song deleted."));
    case "setAlbumLock": { const pw = await ask("Set an album password. Nobody can add songs to this album without it.", "New album password"); if (pw) act("setAlbumLock", { slug: d.slug, password: pw }, "Album password set."); return }
    case "clearAlbumLock": return act("clearAlbumLock", { slug: d.slug }, "Album password removed. Anyone can add songs now.");
    case "deleteAlbum": return twice("a" + d.slug, () => act("deleteAlbum", { slug: d.slug }, "Album deleted."));
    case "newColl": editing = { id: "", name: "", desc: "", songIds: [], find: "" }; return draw();
    case "editColl": { const c = data.collections.find(x => x.id === d.id); editing = { id: c.id, name: c.name, desc: c.desc || "", songIds: [...c.songIds], find: "" }; return draw() }
    case "cancelColl": editing = null; return draw();
    case "saveColl": { const c = editing; if (!c.name.trim()) return toast("Give it a name first."); const r = await call("saveCollection", { collection: { id: c.id, name: c.name, desc: c.desc, songIds: c.songIds } }).catch(err => { toast(err.message) }); if (r) { data = r; editing = null; toast("Saved."); draw() } return }
    case "deleteCollection": return twice("c" + d.id, () => act("deleteCollection", { id: d.id }, "Featured album deleted."));
  }
});

if (auth) { call("login").then(d => { data = d; portal() }).catch(() => loginView()) } else loginView();

// Show messages above any open dialog.
(() => { const t = $("toast"); if (!t || !t.showPopover) return; t.setAttribute("popover", "manual");
  new MutationObserver(() => { try { if (t.matches(":popover-open")) t.hidePopover(); if (t.textContent.trim()) t.showPopover() } catch {} }).observe(t, { childList: true, characterData: true, subtree: true }) })();
