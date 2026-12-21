/* Cover art read from the audio file itself (MP3 ID3 tags). */
(() => {
  const sync4 = (u, i) => (u[i] << 21) | (u[i + 1] << 14) | (u[i + 2] << 7) | u[i + 3];
  function id3Cover(buf) {
    const u = new Uint8Array(buf), v = new DataView(buf);
    if (u[0] !== 0x49 || u[1] !== 0x44 || u[2] !== 0x33) return null;
    const ver = u[3], end = Math.min(10 + sync4(u, 6), buf.byteLength), L = ver === 2 ? 3 : 4, H = ver === 2 ? 6 : 10;
    let p = 10;
    if (u[5] & 0x40) p += ver === 4 ? sync4(u, 10) : v.getUint32(10) + 4;
    while (p + H <= end) {
      const id = String.fromCharCode(...u.slice(p, p + L));
      if (!/^[A-Z0-9]+$/.test(id)) break;
      const sz = ver === 2 ? (u[p + 3] << 16) | (u[p + 4] << 8) | u[p + 5] : ver === 4 ? sync4(u, p + 4) : v.getUint32(p + 4);
      const s = p + H, e = s + sz;
      if (sz <= 0 || e > buf.byteLength) break;
      if (id === "APIC" || id === "PIC") {
        const enc = u[s]; let q = s + 1, mime = "image/jpeg";
        if (id === "PIC") q += 3;
        else { let z = q; while (u[z]) z++; mime = String.fromCharCode(...u.slice(q, z)) || mime; q = z + 1 }
        q++; // picture type
        if (enc === 1 || enc === 2) { while (q + 1 < e && (u[q] || u[q + 1])) q += 2; q += 2 }
        else { while (q < e && u[q]) q++; q++ }
        return new Blob([u.slice(q, e)], { type: mime.includes("/") ? mime : "image/jpeg" });
      }
      p = e;
    }
    return null;
  }
  const tagSize = h => h[0] === 0x49 && h[1] === 0x44 && h[2] === 0x33 ? 10 + sync4(h, 6) : 0;
  globalThis.id3Cover = id3Cover;
  globalThis.coverFromFile = async f => {
    try { const n = tagSize(new Uint8Array(await f.slice(0, 10).arrayBuffer())); return n ? id3Cover(await f.slice(0, Math.min(n, 12e6)).arrayBuffer()) : null } catch { return null }
  };
  if (typeof document === "undefined") return;

  async function remote(s) {
    for (const u of ["/_offline/" + s.id, `https://www.googleapis.com/drive/v3/files/${s.driveId}?alt=media&key=${API_KEY}`]) {
      try {
        const h = await fetch(u, { headers: { Range: "bytes=0-9" } });
        if (h.status !== 206) continue;
        const n = tagSize(new Uint8Array(await h.arrayBuffer())); if (!n) return null;
        const r = await fetch(u, { headers: { Range: `bytes=0-${Math.min(n, 12e6) - 1}` } });
        if (r.status === 206) return id3Cover(await r.arrayBuffer());
      } catch {}
    }
    return null;
  }
  const urls = new Map();
  async function embedCover(s) {
    if (!s || s.cover || songImg(s) !== LOGO) return; // only when no cover was set
    let u = urls.get(s.id);
    if (u === undefined) { urls.set(s.id, null); const b = await remote(s); u = b ? URL.createObjectURL(b) : null; urls.set(s.id, u) }
    if (!u || queue[cur]?.id !== s.id) return;
    for (const i of ["mart", "fart", "dlabel"]) $(i).style.backgroundImage = `url('${u}'),url('${LOGO}')`;
    $("bg").style.backgroundImage = `url('${u}')`; $("full").style.setProperty("--art", `url('${u}')`);
    if (navigator.mediaSession) navigator.mediaSession.metadata = new MediaMetadata({ title: s.title, artist: s.artist, album: s.album, artwork: [{ src: u, sizes: "512x512" }] });
  }
  const _start = start;
  start = function () { _start.apply(this, arguments); embedCover(queue[cur]) };
})();
