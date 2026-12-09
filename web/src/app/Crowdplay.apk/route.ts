// Serves the Android app from the site itself, so a visitor never lands on GitHub.
// CI publishes each build to the repo's android-latest release; this streams that file
// under the site's own URL and lets Vercel's edge cache it for a few minutes.
const SOURCE = 'https://github.com/spookyambassador98/crowdplay/releases/download/android-latest/Crowdplay.apk';

export async function GET(): Promise<Response> {
  const upstream = await fetch(SOURCE, { redirect: 'follow', cache: 'no-store' });
  if (!upstream.ok || !upstream.body) {
    return new Response('The Android build is not available right now. Try again in a minute.', { status: 502 });
  }
  const headers = new Headers({
    'content-type': 'application/vnd.android.package-archive',
    'content-disposition': 'attachment; filename="Crowdplay.apk"',
    'cache-control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600',
  });
  const length = upstream.headers.get('content-length');
  if (length) headers.set('content-length', length);
  return new Response(upstream.body, { status: 200, headers });
}
