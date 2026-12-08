package app.crowdplay.live

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.togetherWith
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import app.crowdplay.live.ui.CrowdplayTheme
import app.crowdplay.live.ui.GAMES
import app.crowdplay.live.ui.GameScreen
import app.crowdplay.live.ui.IntroScreen
import app.crowdplay.live.ui.LobbyScreen
import app.crowdplay.live.ui.LocalHaptics
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private val deepLinkRoom = mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        // A live show should never dim mid-round.
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        deepLinkRoom.value = roomFrom(intent)
        val prefs = Prefs(this)
        val haptics = AndroidHaptics(this)
        setContent {
            CrowdplayTheme {
                CompositionLocalProvider(LocalHaptics provides haptics) {
                    App(prefs, deepLinkRoom.value) { deepLinkRoom.value = null }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        roomFrom(intent)?.let { deepLinkRoom.value = it }
    }

    /** Opens rooms from links like https://crowdplay-zeta.vercel.app/play?room=ABCDE or crowdplay://play?room=ABCDE. */
    private fun roomFrom(intent: Intent?): String? =
        intent?.data?.getQueryParameter("room")?.uppercase()?.filter { it.isLetterOrDigit() }?.take(12)?.ifBlank { null }
}

@Composable
private fun App(prefs: Prefs, deepLink: String?, consumeDeepLink: () -> Unit) {
    val scope = rememberCoroutineScope()
    val api = remember { Api(BuildConfig.SERVER_URL) }
    val client = remember { LiveClient(BuildConfig.SERVER_URL, prefs, scope, name = { prefs.name }) }
    var name by remember { mutableStateOf(prefs.name) }
    // "intro", "lobby" or a room code.
    var screen by rememberSaveable { mutableStateOf("intro") }
    var lobby by remember { mutableStateOf<List<LobbyRoom>?>(null) }

    // Wake the server as soon as the app opens, then keep the picker's numbers live.
    LaunchedEffect(screen) {
        while (screen == "intro" || screen == "lobby") {
            api.lobby()?.let { lobby = it }
            delay(if (lobby == null) 2_000 else 5_000)
        }
    }

    LaunchedEffect(deepLink, name) {
        if (deepLink != null && name != null) {
            screen = deepLink
            consumeDeepLink()
        }
    }

    BackHandler(enabled = screen != "intro" && screen != "lobby") { screen = "lobby" }

    // Leaving the app lets go of the button and closes the socket; coming back rejoins.
    val owner = LocalLifecycleOwner.current
    DisposableEffect(owner, screen) {
        val obs = LifecycleEventObserver { _, e ->
            val inGame = screen != "intro" && screen != "lobby"
            if (e == Lifecycle.Event.ON_STOP && inGame) {
                client.hold(false)
                client.stop()
            } else if (e == Lifecycle.Event.ON_START && inGame) {
                client.start(screen)
            }
        }
        owner.lifecycle.addObserver(obs)
        onDispose { owner.lifecycle.removeObserver(obs) }
    }

    AnimatedContent(
        targetState = screen,
        transitionSpec = { (fadeIn(tween(450)) + scaleIn(tween(450), initialScale = 1.06f)) togetherWith fadeOut(tween(250)) },
        label = "screen",
    ) { s ->
        when (s) {
            "intro" -> IntroScreen(name, lobby?.sumOf { it.players + it.viewers }) { n ->
                val renamed = n != prefs.name
                prefs.name = n
                name = n
                val token = prefs.token
                if (renamed && token != null) scope.launch { api.rename(token, n) }
                screen = "lobby"
            }
            "lobby" -> LobbyScreen(name ?: "Guest", lobby, onPick = { screen = it.code }, onRename = { screen = "intro" })
            else -> GameScreen(client, s, GAMES.firstOrNull { it.code == s }?.title ?: "Room $s") { screen = "lobby" }
        }
    }
}
