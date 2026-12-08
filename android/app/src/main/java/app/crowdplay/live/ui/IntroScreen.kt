package app.crowdplay.live.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationVector1D
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * First screen: the one big button. Press it and the room lights up, rings go out,
 * the crowd counter jumps; then you pick a name and walk into the show.
 */
@Composable
fun IntroScreen(savedName: String?, playersOnline: Int?, onEnter: (String) -> Unit) {
    val haptics = LocalHaptics.current
    val scope = rememberCoroutineScope()
    var pressed by remember { mutableStateOf(false) }
    var step by remember { mutableIntStateOf(0) } // 0 hero, 1 name
    val energy = remember { Animatable(0.15f) }
    val rings = remember { mutableStateListOf<Animatable<Float, AnimationVector1D>>() }
    var presses by remember { mutableIntStateOf(0) }

    // Headline lines rise in one after another.
    val rise = remember { List(3) { Animatable(0f) } }
    LaunchedEffect(Unit) {
        rise.forEachIndexed { i, a ->
            launch { delay(150L + i * 180L); a.animateTo(1f, tween(700, easing = FastOutSlowInEasing)) }
        }
    }

    fun ring() {
        val a = Animatable(0f)
        rings += a
        scope.launch {
            a.animateTo(1f, tween(1100, easing = LinearEasing))
            rings.remove(a)
        }
    }

    Box(Modifier.fillMaxSize().background(CP.Ink)) {
        CrowdBackdrop(energy.value, CP.Volt)
        Column(
            Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding().padding(horizontal = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(Modifier.height(18.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("CROWDPLAY", style = Type.Mono.copy(color = CP.Paper, fontSize = 13.sp, letterSpacing = 4.sp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    LiveDot(size = 6.dp)
                    Label(playersOnline?.let { "${it.grouped()} in the shows" } ?: "waking server…")
                }
            }
            Spacer(Modifier.height(36.dp))
            val lines = listOf("One button.", "A thousand", "players.")
            lines.forEachIndexed { i, line ->
                Text(
                    line,
                    style = Type.Display.copy(fontSize = 48.sp, lineHeight = 50.sp, brush = if (i == 2) CP.Iris else null),
                    modifier = Modifier.fillMaxWidth().graphicsLayer {
                        alpha = rise[i].value
                        translationY = (1f - rise[i].value) * 60f
                    },
                )
            }
            Text(
                "Live games for the whole crowd at once: Last One Standing, Crowd vs Host and the Million Button.",
                style = Type.Body, modifier = Modifier.fillMaxWidth().padding(top = 12.dp).graphicsLayer { alpha = rise[2].value },
            )
            Box(Modifier.fillMaxWidth().weight(1f), contentAlignment = Alignment.Center) {
                // Shock rings from every press.
                Canvas(Modifier.fillMaxSize()) {
                    for (a in rings) {
                        val k = a.value
                        drawCircle(
                            CP.Volt.copy(alpha = (1f - k) * 0.7f), radius = size.minDimension * (0.25f + 0.6f * k),
                            center = Offset(size.width / 2, size.height * 0.55f), style = Stroke(width = 6f * (1f - k) + 1f),
                        )
                    }
                }
                AnimatedContent(
                    targetState = step,
                    transitionSpec = { (fadeIn(tween(400)) + slideInVertically { it / 4 }) togetherWith fadeOut(tween(200)) },
                    label = "intro",
                ) { s ->
                    if (s == 0) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Button3D(
                                color = CP.Volt,
                                depth = if (pressed) 1f else 0f,
                                glow = 0.5f + 0.5f * energy.value,
                                modifier = Modifier.fillMaxWidth(0.8f).pressAndHold(
                                    enabled = true,
                                    onDown = {
                                        pressed = true
                                        presses++
                                        haptics.heavy()
                                        ring()
                                        scope.launch { energy.animateTo(1f, tween(120)) }
                                    },
                                    onUp = {
                                        pressed = false
                                        scope.launch {
                                            energy.animateTo(0.35f, tween(900))
                                        }
                                        scope.launch { delay(380); step = 1 }
                                    },
                                ),
                            ) { Text("PRESS", style = Type.Display.copy(fontSize = 30.sp, color = CP.Ink)) }
                            Label("Press the button", Modifier.padding(top = 6.dp))
                        }
                    } else {
                        NameStep(savedName, onEnter)
                    }
                }
            }
        }
    }
}

@Composable
private fun NameStep(savedName: String?, onEnter: (String) -> Unit) {
    val haptics = LocalHaptics.current
    var name by remember { mutableStateOf(savedName ?: "") }
    val ok = name.trim().length >= 2
    val go = { if (ok) { haptics.success(); onEnter(name.trim().take(24)) } }
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        Label("Your name on the leaderboard")
        Spacer(Modifier.height(10.dp))
        BasicTextField(
            value = name,
            onValueChange = { name = it.take(24) },
            singleLine = true,
            textStyle = Type.Display.copy(fontSize = 30.sp),
            cursorBrush = SolidColor(CP.Volt),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Go),
            keyboardActions = KeyboardActions(onGo = { go() }),
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(CP.Ink2).border(1.dp, CP.Line, RoundedCornerShape(20.dp)).padding(18.dp),
            decorationBox = { inner ->
                Box {
                    if (name.isEmpty()) Text("Type a name", style = Type.Display.copy(fontSize = 30.sp, color = CP.Mute.copy(alpha = 0.5f)))
                    inner()
                }
            },
        )
        Spacer(Modifier.height(16.dp))
        Box(
            Modifier.fillMaxWidth().height(64.dp).clip(RoundedCornerShape(32.dp)).background(if (ok) CP.Volt else CP.Ink3).onPress(enabled = ok) { go() },
            contentAlignment = Alignment.Center,
        ) { Text("ENTER THE SHOW  →", style = Type.Display.copy(fontSize = 18.sp, color = if (ok) CP.Ink else CP.Mute)) }
    }
}
