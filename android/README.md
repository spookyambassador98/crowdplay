# Crowdplay for Android

Native Android client for Crowdplay, in Kotlin with Jetpack Compose. It connects to the same realtime server as the web demo, so phones and browsers play in the same rooms at the same moment.

**Download:** [Crowdplay.apk](https://github.com/spookyambassador98/crowdplay/releases/download/android-latest/Crowdplay.apk) (latest CI build, Android 8.0+).

## What it does

- **Last One Standing**: a field of up to 1,400 dots, one per entrant. Each cut flashes the eliminated half red and switches it off in a random wave; your dot is white and goes last. Reaction stages use a 3D button that registers on finger down, not release.
- **Crowd vs Host**: one runner steered by everyone's votes, live tally bars, host walls that pop in, a spring-animated runner, screen shake and a heavy haptic on a hit.
- **The Million Button**: press-and-hold with separate down/up events, a low continuous rumble under your finger, a glow that heats up the longer you hold, and the host's distractions (fake "time's up", a bait button, an earthquake that shakes the screen and the phone).
- **Quick quiz** and press-first rounds, a live leaderboard whose rows slide as ranks change, achievement toasts.
- Haptics per moment, using Android's rich primitives (slow rise, thud, click) where the phone supports them, with waveform fallbacks.
- Room links from the host page (`/play?room=CODE`) open in the app.

## Layout

| Module | What |
| --- | --- |
| `protocol/` | Pure Kotlin/JVM: the wire protocol, a reducer that mirrors `web/src/lib/useLive.ts`, and the OkHttp WebSocket client with jittered reconnects. No Android, so it is tested on the JVM. |
| `app/` | Compose UI, haptics, the activity. |

## Tests

`protocol` has reducer unit tests and a live test that plays every room on a real server with the same client the app uses: it taps in Last One Standing (and must be acknowledged), votes in Crowd vs Host, presses and releases the Million Button, and answers a quiz round. CI starts the server from `../server` and runs them on every push.

```bash
# server on :8787 first (pnpm --filter server dev), then:
CROWDPLAY_SERVER=http://localhost:8787 ./gradlew :protocol:test
./gradlew :app:assembleRelease   # needs the Android SDK
```

The release is signed with `app/demo.keystore`, a demo key committed on purpose so each CI build installs over the last one. It is not meant for a store release.
