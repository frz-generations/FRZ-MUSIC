// Pop-out mini player: a small always-on-top window that floats over other apps.
// Desktop Chrome/Edge: full player window (art, title, previous / play / next, progress).
// Other desktop browsers: falls back to a floating video window with the song title.
// Phones: use the lock-screen / notification controls (already wired through Media Session).
(() => {
  const POP = "M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2v-7h-2zM14 3v2h3.6l-9.8 9.8 1.4 1.4L19 6.4V10h2V3z";
  I.pop = POP;
  document.querySelectorAll('[data-c="pop"]').forEach(b => b.innerHTML = icon("pop"));

  let pw = null, fallbackVideo = null;

  const css = `*{box-sizing:border-box}body{margin:0;height:100vh;display:flex;gap:12px;align-items:center;padding:12px;background:radial-gradient(circle at 100% 0,#2f8bff55,transparent 55%),radial-gradient(circle at 0 100%,#ff8a1f33,transparent 55%) #060a1c;color:#f3f6ff;font:14px/1.3 system-ui,sans-serif;overflow:hidden}
  #art{width:84px;height:84px;border-radius:10px;flex:none;background:#0b1124 center/cover;display:grid;place-items:center;font-size:28px}
  .m{flex:1;min-width:0}.t{font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.s{color:#c9c4ee;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .r{display:flex;gap:8px;margin-top:8px;align-items:center}
  button{width:38px;height:38px;border:0;border-radius:50%;background:#ffffff22;color:#fff;padding:8px;cursor:pointer}button.p{background:linear-gradient(120deg,#ff8a1f,#ffb340);color:#1b0e00;width:44px;height:44px}
  button:hover{filter:brightness(1.2)}svg{width:100%;height:100%;fill:currentColor;display:block}
  .b{height:4px;background:#ffffff26;border-radius:4px;margin-top:10px;overflow:hidden}.b i{display:block;height:100%;width:0;background:linear-gradient(90deg,#2f8bff,#ff8a1f)}`;

  function sync() {
    if (!pw || pw.closed) return;
    const d = pw.document, s = queue[cur];
    if (!s) return;
    const u = songImg(s);
    d.getElementById("art").style.backgroundImage = `url('${new URL(u, location.href).href}')`;
    d.getElementById("t").textContent = s.title;
    d.getElementById("s").textContent = s.artist;
    d.getElementById("pp").innerHTML = icon(a.paused ? "play" : "pause");
    d.getElementById("bar").style.width = (a.currentTime / a.duration * 100 || 0) + "%";
    pw.document.title = s.title + " | FRZ Music";
  }

  async function openDoc() {
    pw = await documentPictureInPicture.requestWindow({ width: 380, height: 130 });
    const d = pw.document;
    d.head.innerHTML = `<meta charset="utf-8"><style>${css}</style>`;
    d.body.innerHTML = `<div id="art"></div><div class="m"><div class="t" id="t"></div><div class="s" id="s"></div>
      <div class="r"><button id="pv" aria-label="Previous"></button><button id="pp" class="p" aria-label="Play or pause"></button><button id="nx" aria-label="Next"></button></div>
      <div class="b"><i id="bar"></i></div></div>`;
    d.getElementById("pv").innerHTML = icon("prev");
    d.getElementById("nx").innerHTML = icon("next");
    d.getElementById("pv").onclick = () => ctl.prev();
    d.getElementById("nx").onclick = () => ctl.next();
    d.getElementById("pp").onclick = () => ctl.pp();
    pw.addEventListener("pagehide", () => { pw = null; });
    sync();
  }

  async function openVideo() {
    const c = document.createElement("canvas"); c.width = 480; c.height = 270;
    const x = c.getContext("2d"), v = fallbackVideo = document.createElement("video");
    const draw = () => {
      const s = queue[cur] || {}, g = x.createLinearGradient(0, 0, 480, 270);
      g.addColorStop(0, "#1b0f4d"); g.addColorStop(1, "#c2378f");
      x.fillStyle = g; x.fillRect(0, 0, 480, 270);
      x.fillStyle = "#fff"; x.textAlign = "center";
      x.font = "700 34px sans-serif"; x.fillText((s.title || "FRZ Music").slice(0, 26), 240, 130);
      x.font = "20px sans-serif"; x.fillStyle = "#ffd98a"; x.fillText((s.artist || "").slice(0, 36), 240, 168);
    };
    draw(); v.srcObject = c.captureStream(5); v.muted = true;
    v._draw = draw; v._timer = setInterval(draw, 400);
    await v.play(); await v.requestPictureInPicture();
    v.addEventListener("leavepictureinpicture", () => { clearInterval(v._timer); fallbackVideo = null; });
  }

  ctl.pop = async () => {
    if (!queue[cur]) return toast("Play a song first, then pop it out.");
    try {
      if (pw && !pw.closed) { pw.close(); return; }
      if (fallbackVideo && document.pictureInPictureElement) { document.exitPictureInPicture(); return; }
      if ("documentPictureInPicture" in window) await openDoc();
      else if (document.pictureInPictureEnabled) await openVideo();
      else toast("Pop-out needs desktop Chrome or Edge. On a phone, use the lock-screen controls.");
    } catch (e) { toast("Couldn’t open the pop-out player."); }
  };

  // keep the pop-out in step with the song
  const _start = start;
  start = function () { _start(); sync(); };
  for (const ev of ["play", "pause", "timeupdate"]) a.addEventListener(ev, sync);
})();
