/* Offline playback + install button. Loaded after app.js. */
(() => {
  if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));

  const AUDIO = "frz-audio-v1", KEY = "frzOffline", SONGS = "frzSongs";
  let ids; try { ids = new Set(JSON.parse(localStorage[KEY] || "[]")) } catch { ids = new Set() }
  const keep = () => { try { localStorage[KEY] = JSON.stringify([...ids]) } catch {} };
  const stream = s => `https://www.googleapis.com/drive/v3/files/${s.driveId}?alt=media&key=${API_KEY}`;

  const css = document.createElement("style");
  css.textContent = `[data-off] svg:last-child,[data-off].saved svg:first-child{display:none!important}
[data-off].saved svg:last-child{display:block!important}[data-off].saved{color:var(--orange)}
[data-off].busy{opacity:.5;animation:offpulse 1s infinite alternate}@keyframes offpulse{to{opacity:1}}
.is-offline .song:not(.off-ok){opacity:.4}#offbar{display:none;text-align:center;padding:6px;background:#1e2849;font-size:.9rem}.is-offline #offbar{display:block}`;
  document.head.append(css);
  const bar = document.createElement("div"); bar.id = "offbar"; bar.textContent = "You’re offline. Songs saved with the download button still play.";
  document.body.prepend(bar);

  // Remember the song list so the library opens with no internet.
  const online = post;
  post = async function (body) {
    try { const j = await online(body); if (!body) try { localStorage[SONGS] = JSON.stringify(j) } catch {} return j }
    catch (e) { if (!body && localStorage[SONGS]) return JSON.parse(localStorage[SONGS]); throw e }
  };
  sync(true);

  // Saved songs play from the cache through the service worker.
  const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "src");
  Object.defineProperty(a, "src", { configurable: true, get() { return d.get.call(a) },
    set(v) { const s = queue[cur]; d.set.call(a, s && ids.has(s.id) && String(v).includes("alt=media") ? "/_offline/" + s.id : v) } });
  a.addEventListener("error", () => {
    const m = /\/_offline\/([\w-]+)$/.exec(a.src), s = queue[cur];
    if (!m) return;
    ids.delete(m[1]); keep(); mark();
    if (s && navigator.onLine) { d.set.call(a, stream(s)); a.play().catch(() => {}) }
  });
  const _play = play;
  play = function (id) {
    if (!navigator.onLine && !ids.has(id)) return toast("This song isn’t saved for offline. Tap its download button while online.");
    return _play(id);
  };

  function mark() {
    document.querySelectorAll("[data-off]").forEach(b => { b.classList.toggle("saved", ids.has(b.dataset.off)); b.title = ids.has(b.dataset.off) ? "Saved offline. Tap to remove" : "Save for offline" });
    document.querySelectorAll("[data-play]").forEach(r => r.classList.toggle("off-ok", ids.has(r.dataset.play)));
  }
  new MutationObserver(mark).observe(view, { childList: true, subtree: true }); mark();
  const net = () => { document.body.classList.toggle("is-offline", !navigator.onLine); if (!navigator.onLine) toast("You’re offline. Saved songs still play."); else sync() };
  addEventListener("online", net); addEventListener("offline", net);
  if (!navigator.onLine) document.body.classList.add("is-offline");

  document.addEventListener("click", async e => {
    const b = e.target.closest("[data-off]"); if (!b) return;
    e.stopPropagation(); if (b.classList.contains("busy")) return;
    const id = b.dataset.off, c = await caches.open(AUDIO);
    if (ids.has(id)) { await c.delete("/_offline/" + id); ids.delete(id); keep(); return mark() }
    const x = songs.find(s => s.id === id), s = x && full(x);
    if (!s || locked(x)) return toast("Unlock this song first.");
    if (!navigator.onLine) return toast("Connect to the internet to save songs.");
    b.classList.add("busy"); toast("Saving “" + s.title + "”…");
    try {
      const r = await fetch(stream(s)); if (!r.ok) throw 0;
      await c.put("/_offline/" + id, r); ids.add(id); keep(); navigator.storage?.persist?.();
      toast("Saved. “" + s.title + "” plays offline.");
    } catch { await c.delete("/_offline/" + id); toast("Couldn’t save this song. Check your connection and Drive sharing.") }
    b.classList.remove("busy"); mark();
  }, true);

  // Install as an app.
  let ev;
  const btn = document.createElement("button"); btn.className = "ghost"; btn.hidden = true; btn.textContent = "Install app";
  document.querySelector("header").append(btn);
  addEventListener("beforeinstallprompt", e => { e.preventDefault(); ev = e; btn.hidden = false });
  btn.onclick = async () => { if (!ev) return; ev.prompt(); await ev.userChoice; ev = null; btn.hidden = true };
  addEventListener("appinstalled", () => { btn.hidden = true; toast("FRZ Music is installed.") });
})();
