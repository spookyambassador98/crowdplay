package app.crowdplay.live.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.crowdplay.live.Fx
import app.crowdplay.live.LiveClient
import app.crowdplay.live.LiveState
import app.crowdplay.live.Status
import app.crowdplay.live.ui.stages.CrowdStage
import app.crowdplay.live.ui.stages.HoldStage
import app.crowdplay.live.ui.stages.QuizStage
import app.crowdplay.live.ui.stages.SurvivalStage
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Which screen a state shows. Changing it cross-fades the stage. */
private fun stageOf(s: LiveState): String = when {
    s.status != Status.OPEN && s.phase == "connecting" -> "connecting"
    s.phase == "survival" && s.sv != null -> "survival"
    s.phase == "crowd" && s.cr != null -> "crowd"
    s.phase == "hold" && s.hd != null -> "hold"
    s.phase == "question" || s.phase == "armed" || s.phase == "reveal" -> "quiz"
    else -> "idle"
}

@Composable
fun GameScreen(client: LiveClient, room: String, title: String, onBack: () -> Unit) {
    val state by client.state.collectAsState()
    val haptics = LocalHaptics.current
    val shaker = remember { Shaker() }
    val flash = remember { Flash() }
    val confetti = remember { Confetti() }
    val energy = remember { Animatable(0.2f) }
    val scope = rememberCoroutineScope()

    DisposableEffect(room) {
        client.start(room)
        onDispose { client.leave(room) }
    }

    // Every moment from the server becomes something you feel and see.
    LaunchedEffect(client) {
        client.fx.collect { fx ->
            fun pump(to: Float) = scope.launch { energy.animateTo(to, tween(150)); energy.animateTo(0.25f, tween(1800)) }
            when (fx) {
                Fx.Go, Fx.StageGo, Fx.HoldGo -> { haptics.go(); pump(1f); scope.launch { flash.flash(CP.Volt, 0.22f, 350) } }
                Fx.StageArmed -> haptics.tick()
                is Fx.Answered -> if (!fx.ok && fx.reason == "false_start") {
                    haptics.fail(); scope.launch { shaker.shake(0.7f) }; scope.launch { flash.flash(CP.Hot, 0.35f) }
                } else if (fx.correct == true) haptics.success()
                is Fx.Revealed -> when (fx.youCorrect) {
                    true -> { haptics.success(); pump(0.9f); confetti.burst(70, 0.5f, 0.5f) }
                    false -> haptics.fail()
                    null -> haptics.tick()
                }
                is Fx.Cut -> { haptics.heavy(); pump(1f); scope.launch { shaker.shake(0.5f) } }
                is Fx.Survived -> { haptics.success(); scope.launch { flash.flash(CP.Volt, 0.3f) }; confetti.burst(50, 0.5f, 0.35f, listOf(CP.Volt, CP.Paper)) }
                is Fx.Eliminated -> { haptics.fail(); scope.launch { shaker.shake(1.2f) }; scope.launch { flash.flash(CP.Hot, 0.55f, 900) } }
                is Fx.SurvivalEnd -> { if (fx.youWon) { haptics.win(); confetti.burst(260) } else haptics.heavy(); pump(1f) }
                Fx.VoteOpen -> haptics.tick()
                Fx.Trap -> { haptics.heavy(); scope.launch { shaker.shake(0.35f) } }
                is Fx.Moved -> when {
                    fx.hit -> { haptics.fail(); scope.launch { shaker.shake(1f) }; scope.launch { flash.flash(CP.Hot, 0.45f) } }
                    fx.coin -> { haptics.success(); confetti.burst(28, 0.5f, 0.6f, listOf(CP.Sun)) }
                    else -> haptics.tick()
                }
                is Fx.CrowdEnd -> { if (fx.crowdWon) { haptics.win(); confetti.burst(220) } else { haptics.fail(); scope.launch { flash.flash(CP.Hot, 0.4f) } }; pump(1f) }
                is Fx.LetGo -> { haptics.fail(); scope.launch { flash.flash(CP.Hot, 0.4f) } }
                is Fx.Distraction -> when (fx.kind) {
                    "quake" -> { haptics.quake(); scope.launch { shaker.shake(2.2f) } }
                    "fake_end" -> { haptics.success(); confetti.burst(90) }
                    else -> haptics.heavy()
                }
                is Fx.HoldEnd -> { if (fx.youWon) { haptics.win(); confetti.burst(300) } else haptics.heavy(); pump(1f) }
                is Fx.Achievement -> haptics.success()
                Fx.NewShow -> pump(0.8f)
            }
            Unit
        }
    }

    // A low rumble under your finger while you hold the Million Button.
    val rumbling = state.hd?.let { it.pressing && it.phase != "end" } == true
    DisposableEffect(rumbling) {
        haptics.rumble(rumbling)
        onDispose { haptics.rumble(false) }
    }

    val stage = stageOf(state)
    val tint = when (stage) {
        "survival" -> if (state.sv?.you == "out") CP.Hot else CP.Volt
        "crowd" -> CP.Sky
        "hold" -> if (state.hd?.pressing == true) CP.Volt else CP.Hot
        else -> CP.Volt
    }
    Box(Modifier.fillMaxSize().background(CP.Ink)) {
        CrowdBackdrop(energy.value, tint)
        Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().shake(shaker)) {
            TopBar(state, title, onBack)
            AnimatedContent(
                targetState = stage,
                transitionSpec = { (fadeIn(tween(350)) + scaleIn(initialScale = 0.94f)) togetherWith fadeOut(tween(200)) },
                modifier = Modifier.fillMaxWidth().weight(1f),
                label = "stage",
            ) { which ->
                when (which) {
                    "connecting" -> Connecting()
                    "survival" -> SurvivalStage(state) { s, c -> client.tap(s, c) }
                    "crowd" -> CrowdStage(state) { client.vote(it) }
                    "hold" -> HoldStage(state) { client.hold(it) }
                    "quiz" -> QuizStage(state) { r, c -> client.answer(r, c) }
                    else -> Idle(state)
                }
            }
        }
        FlashLayer(flash)
        ConfettiLayer(confetti)
        Toasts(state, client)
        AnimatedVisibility(
            visible = state.status != Status.OPEN && stage != "connecting",
            enter = slideInVertically { -it }, exit = slideOutVertically { -it },
            modifier = Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(top = 60.dp),
        ) { Chip("Reconnecting…", CP.Sun) }
    }
}

@Composable
private fun TopBar(state: LiveState, title: String, onBack: () -> Unit) {
    val haptics = LocalHaptics.current
    Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(
            Modifier.size(40.dp).clip(CircleShape).border(1.dp, CP.Line, CircleShape).onPress { haptics.tick(); onBack() },
            contentAlignment = Alignment.Center,
        ) { Text("←", style = Type.Display.copy(fontSize = 20.sp)) }
        Spacer(Modifier.size(10.dp))
        Column(Modifier.weight(1f)) {
            Text(title, style = Type.Display.copy(fontSize = 18.sp), maxLines = 1, overflow = TextOverflow.Ellipsis)
            Row(verticalAlignment = Alignment.CenterVertically) {
                LiveDot(size = 6.dp)
                Label("Live · ${(state.lb?.viewers ?: 0).grouped()} watching · ${(state.lb?.players ?: 0).grouped()} playing")
            }
        }
        state.you?.let { y ->
            Column(horizontalAlignment = Alignment.End) {
                TweenNumber(y.score, Type.Display.copy(fontSize = 20.sp, color = CP.Volt), ms = 600)
                Label(if (y.rank > 0) "#${y.rank.grouped()}${if (y.streak > 1) " · ${y.streak}🔥" else ""}" else "score")
            }
        }
    }
}

@Composable
private fun Connecting() {
    val waking = remember { Animatable(0f) }
    LaunchedEffect(Unit) { delay(5_000); waking.animateTo(1f, tween(600)) }
    Column(Modifier.fillMaxSize().padding(32.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        CircularProgressIndicator(color = CP.Volt, strokeWidth = 3.dp)
        Spacer(Modifier.height(20.dp))
        Text("Joining the live show…", style = Type.Display.copy(fontSize = 22.sp))
        Text(
            "The server runs on a free plan and naps when nobody plays. Waking it takes up to a minute.",
            style = Type.Body.copy(textAlign = TextAlign.Center, color = CP.Mute.copy(alpha = waking.value)),
            modifier = Modifier.padding(top = 10.dp),
        )
    }
}

/** Between rounds: show progress and the live leaderboard, rows sliding as ranks change. */
@Composable
private fun Idle(state: LiveState) {
    Column(Modifier.fillMaxSize().padding(horizontal = 20.dp)) {
        Spacer(Modifier.height(12.dp))
        Label("Show ${state.show}")
        Text("Next round in a moment", style = Type.Display.copy(fontSize = 30.sp, lineHeight = 32.sp), modifier = Modifier.padding(top = 4.dp))
        Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            repeat(state.roundsPerShow) { i ->
                Box(Modifier.weight(1f).height(6.dp).clip(RoundedCornerShape(50)).background(if (i < state.roundsInShow) CP.Volt else CP.Ink3))
            }
        }
        Spacer(Modifier.height(22.dp))
        Leaderboard(state, Modifier.fillMaxWidth().weight(1f))
    }
}

@Composable
fun Leaderboard(state: LiveState, modifier: Modifier = Modifier) {
    val rows = state.lb?.top ?: emptyList()
    Column(modifier) {
        Row(Modifier.fillMaxWidth().padding(bottom = 8.dp), horizontalArrangement = Arrangement.SpaceBetween) {
            Label("Leaderboard")
            Label("${(state.lb?.answers ?: 0).grouped()} answers")
        }
        LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            itemsIndexed(rows, key = { _, r -> r.id }) { i, r ->
                val you = r.id == state.you?.id
                Row(
                    Modifier.animateItem().fillMaxWidth().clip(RoundedCornerShape(16.dp))
                        .background(if (you) CP.Volt.copy(alpha = 0.16f) else CP.Ink2.copy(alpha = 0.8f))
                        .border(1.dp, if (you) CP.Volt else CP.Line, RoundedCornerShape(16.dp))
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        "${i + 1}", style = Type.Mono.copy(fontSize = 14.sp, color = if (i < 3) listOf(CP.Sun, CP.Paper, CP.Hot)[i] else CP.Mute),
                        modifier = Modifier.size(28.dp),
                    )
                    Text(
                        (r.badge?.let { "$it " } ?: "") + r.name + if (you) " (you)" else "",
                        style = Type.Display.copy(fontSize = 16.sp, color = if (you) CP.Volt else CP.Paper),
                        maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f),
                    )
                    TweenNumber(r.score, Type.Mono.copy(fontSize = 15.sp, color = CP.Paper), ms = 500)
                }
            }
        }
    }
}

@Composable
private fun Toasts(state: LiveState, client: LiveClient) {
    val t = state.toasts.firstOrNull()
    LaunchedEffect(t?.key) {
        if (t != null) {
            delay(3_500)
            client.dismiss(t.key)
        }
    }
    AnimatedVisibility(
        visible = t != null,
        enter = slideInVertically { -it * 2 } + fadeIn(), exit = slideOutVertically { -it * 2 } + fadeOut(),
        modifier = Modifier.fillMaxWidth().statusBarsPadding().padding(16.dp),
    ) {
        val shown = remember(t?.key) { t } ?: return@AnimatedVisibility
        Row(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(CP.Ink2).border(1.dp, CP.Sun, RoundedCornerShape(20.dp)).padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("🏆", style = Type.Display.copy(fontSize = 26.sp))
            Spacer(Modifier.size(12.dp))
            Column {
                Label("Achievement unlocked", color = CP.Sun)
                Text(shown.title, style = Type.Display.copy(fontSize = 17.sp))
                if (shown.desc.isNotBlank()) Text(shown.desc, style = Type.Body.copy(fontSize = 13.sp))
            }
        }
    }
}

