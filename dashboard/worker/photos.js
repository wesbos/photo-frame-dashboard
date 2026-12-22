// Reads Google Photos shared albums (link sharing on) into a list of photos for the frame.
//
// Google offers no API for this any more (since March 2025 the Library API only sees photos an
// app uploaded itself), so this reads the album's public web page. Each photo appears in the
// page's embedded data as  ["AF1Qip…",["https://lh3.googleusercontent.com/…",width,height,…],takenMs,…
// If Google changes that page, this finds nothing and the Worker reports an error instead.

const MAX_PHOTOS = 2000;
const ITEM = /\["(AF1Q[\w-]{20,})",\["(https:\/\/lh3\.googleusercontent\.com\/[^"\\]+)",(\d+),(\d+)/g;

export function photosFromAlbumHtml(html) {
  const out = [], seen = new Set();
  let m;
  ITEM.lastIndex = 0;
  while ((m = ITEM.exec(html)) && out.length < MAX_PHOTOS) {
    const [, id, url, w, h] = m;
    if (seen.has(id)) continue;
    seen.add(id);
    // The time the photo was taken (ms since 1970) is the first 13-digit number after the size.
    const after = html.slice(ITEM.lastIndex, ITEM.lastIndex + 400);
    const t = /\],(\d{12,13}),/.exec(after);
    // A video in the album shows as its still frame.
    out.push({ id, url, w: +w, h: +h, taken: t ? +t[1] : null });
  }
  return out;
}

// Splits the PHOTO_ALBUMS secret (links separated by spaces, commas or new lines).
export function albumLinks(secret) {
  return String(secret || '').split(/[\s,]+/).map((s) => s.trim()).filter((s) => /^https:\/\//i.test(s));
}

export async function fetchAlbum(link) {
  const res = await fetch(link, {
    redirect: 'follow',
    headers: {
      // The full desktop page carries the photo data; ask for English so the layout is the usual one.
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.8'
    }
  });
  if (!res.ok) throw new Error('album page answered HTTP ' + res.status);
  const photos = photosFromAlbumHtml(await res.text());
  if (!photos.length) throw new Error('no photos found in the album page (is link sharing on?)');
  return photos;
}
