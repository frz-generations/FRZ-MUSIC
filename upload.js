// Replaces the old upload page. Load after the main script.
admin = function () {
  view.innerHTML = `<h1>Add a song</h1>
  <label>Song file (up to 25 MB)<input id="file" type="file" accept="audio/*"></label>
  <input id="url" placeholder="Or paste a public Google Drive link">
  <input id="title" placeholder="Song title"><input id="artist" placeholder="Author / artist"><input id="album" placeholder="Album name">
  <label>Song cover<input id="cover" type="file" accept="image/*"></label>
  <label>Album cover<input id="acover" type="file" accept="image/*"></label>
  <input id="secret" type="password" placeholder="Song password (empty means public)">
  <p><button id="add">Add song</button></p><p id="msg" role="status"></p>
  <details><summary>Site owner</summary><input id="key" type="password" placeholder="Admin password">
  <button class="ghost" id="manage">Manage songs</button><div id="list"></div></details>`;
  const v = i => $(i).value.trim(), say = m => $("msg").textContent = m;
  const read = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(",")[1]); r.onerror = no; r.readAsDataURL(f); });
  const list = l => $("list").innerHTML = l.map(s => `<div class="song"><span><b>${esc(s.title)}</b><small>${esc(s.album)}${s.pending ? " (waiting for approval)" : ""}</small></span>
    <a href="https://drive.google.com/file/d/${esc(s.driveId)}/view" target="_blank">Listen</a>
    ${s.pending ? `<button data-ok="${esc(s.id)}">Approve</button>` : ""}<button class="ghost" data-del="${esc(s.id)}">Delete</button></div>`).join("");
  const load = async body => { try { list((await post(body)).songs); } catch (e) { toast(e.message); } };
  $("manage").onclick = () => load({ action: "list", key: $("key").value });
  $("list").addEventListener("click", e => { const id = e.target.dataset.ok; if (id) load({ action: "approve", key: $("key").value, id }); });
  $("add").onclick = async () => {
    const f = $("file").files[0], id = driveId(v("url"));
    if ((!f && !id) || !v("title") || !v("artist") || !v("album")) return say("Choose a file or Drive link, then fill in title, artist and album.");
    if (f && f.size > 25 * 1048576) return say("That file is over 25 MB. Compress it and try again.");
    $("add").disabled = true; say("Uploading. Keep this page open.");
    try {
      const j = await post({ action: "add", key: $("key").value, password: $("secret").value,
        file: f ? { type: f.type, data: await read(f) } : null,
        cover: await shrink($("cover").files[0]), albumCover: await shrink($("acover").files[0]),
        song: { driveId: id, title: v("title"), artist: v("artist"), album: v("album") } });
      songs = j.songs;
      say(j.pending ? "Sent. It appears once the site owner approves it." : "Added. Link: " + location.origin + link(j.added));
    } catch (e) { say(e.message); }
    $("add").disabled = false;
  };
};
if (location.pathname.startsWith("/admin")) admin();
