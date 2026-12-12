// Live TV player (PLAN.md M8). The ONLY file allowed to create a video or iframe element;
// scripts/validate-data.mjs checks that. Nothing loads until the visitor presses Play:
// pressing it creates the player, pressing Stop removes it (and stops all traffic).
//   Tier 2: an official YouTube live stream, in YouTube's privacy-enhanced embed.
//   Tier 3: a free stream the broadcaster publishes, played by the browser itself where it
//           can; there is no extra player library, so some browsers can't play some streams.

const YT_EMBED = 'https://www.youtube-nocookie.com/embed/';

export function embedSrc(e) {
  if (e.yv) return `${YT_EMBED}${encodeURIComponent(e.yv)}`;
  if (e.yc) return `${YT_EMBED}live_stream?channel=${encodeURIComponent(e.yc)}`;
  return null;
}

function makePlayer(e) {
  if (e.tier === 2) {
    const f = document.createElement('iframe');
    f.src = embedSrc(e);
    f.title = `${e.n}, live on YouTube`;
    f.allow = 'encrypted-media; picture-in-picture; fullscreen';
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    f.className = 'live-player';
    return f;
  }
  const v = document.createElement('video');
  // Streams are often HLS playlists, which only some browsers play without a library.
  const hls = /\.m3u8(\?|$)/i.test(e.stream);
  if (hls && !v.canPlayType('application/vnd.apple.mpegurl')) return null;
  v.src = e.stream;
  v.controls = true;
  v.playsInline = true;
  v.className = 'live-player';
  v.setAttribute('aria-label', `${e.n}, live stream`);
  return v;
}

// Adds a Play button (and later the player and a Stop button) for one verified entry.
export function liveControls(e) {
  const box = document.createElement('div');
  box.className = 'live';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'live-btn';
  const label = () => `Watch ${e.n} live`;
  btn.textContent = '▶ Watch live';
  btn.setAttribute('aria-label', label());
  const note = document.createElement('p');
  note.className = 'small muted';
  const proof = document.createElement('a');
  proof.href = e.proof;
  proof.target = '_blank';
  proof.rel = 'noopener noreferrer';
  proof.textContent = 'broadcaster\'s page';
  note.append(e.tier === 2 ? 'Official stream on the broadcaster\'s YouTube channel · ' : 'Free stream published by the broadcaster · ', proof, ` · checked ${e.verified}`);
  let player = null;
  btn.addEventListener('click', () => {
    if (player) {
      player.remove();
      player = null;
      btn.textContent = '▶ Watch live';
      btn.setAttribute('aria-label', label());
      return;
    }
    player = makePlayer(e);
    if (!player) {
      note.replaceChildren('This browser can\'t play this stream here. Open the ', proof, ' to watch it there.');
      btn.disabled = true;
      return;
    }
    box.insertBefore(player, note);
    btn.textContent = '■ Stop';
    btn.setAttribute('aria-label', `Stop ${e.n}`);
  });
  box.append(btn, note);
  return box;
}
