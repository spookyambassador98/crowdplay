package app.crowdplay.live.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameMillis
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.graphicsLayer
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin
import kotlin.random.Random

/** Wall-clock millis, refreshed every frame while composed. */
@Composable
fun rememberNow(): Long {
    val now by produceState(System.currentTimeMillis()) {
        while (true) withFrameMillis { value = System.currentTimeMillis() }
    }
    return now
}

/** Seconds since this composable appeared, for looping ambient motion. */
@Composable
fun rememberSeconds(): Float {
    val t by rememberInfiniteTransition(label = "clock").animateFloat(
        initialValue = 0f, targetValue = 3600f,
        animationSpec = infiniteRepeatable(tween(3_600_000, easing = LinearEasing)), label = "t",
    )
    return t
}

// ---------- screen shake ----------

class Shaker {
    val x = Animatable(0f)
    val y = Animatable(0f)

    suspend fun shake(power: Float = 1f) = coroutineScope {
        val amp = 22f * power
        launch {
            for (i in 0 until 9) {
                val k = 1f - i / 9f
                x.animateTo((if (i % 2 == 0) 1 else -1) * amp * k * (0.6f + Random.nextFloat() * 0.4f), tween(38))
            }
            x.animateTo(0f, spring(Spring.DampingRatioMediumBouncy))
        }
        launch {
            for (i in 0 until 7) {
                val k = 1f - i / 7f
                y.animateTo((Random.nextFloat() - 0.5f) * amp * k, tween(48))
            }
            y.animateTo(0f, spring(Spring.DampingRatioMediumBouncy))
        }
    }
}

fun Modifier.shake(s: Shaker) = graphicsLayer {
    translationX = s.x.value
    translationY = s.y.value
}

// ---------- full-screen flash ----------

class Flash {
    val alpha = Animatable(0f)
    var color by mutableStateOf(Color.White)

    suspend fun flash(c: Color, peak: Float = 0.45f, ms: Int = 650) {
        color = c
        alpha.snapTo(peak)
        alpha.animateTo(0f, tween(ms))
    }
}

@Composable
fun FlashLayer(f: Flash) {
    val a = f.alpha.value
    if (a > 0.003f) {
        Box(
            Modifier.fillMaxSize().background(
                Brush.radialGradient(listOf(f.color.copy(alpha = a * 0.5f), f.color.copy(alpha = a))),
            ),
        )
    }
}

// ---------- confetti ----------

internal class Bit(
    var x: Float, var y: Float, var vx: Float, var vy: Float,
    var rot: Float, val spin: Float, val w: Float, val h: Float, val color: Color, var life: Float,
)

class Confetti {
    internal val bits = ArrayList<Bit>()
    internal var generation by mutableIntStateOf(0)
    internal var frame by mutableLongStateOf(0L)

    /** Fires a burst from (fx, fy), fractions of the screen. */
    fun burst(count: Int = 180, fx: Float = 0.5f, fy: Float = 0.42f, colors: List<Color> = listOf(CP.Volt, CP.Hot, CP.Sky, CP.Sun, CP.Paper)) {
        repeat(count) {
            val a = Random.nextFloat() * 2f * PI.toFloat()
            val speed = 0.35f + Random.nextFloat() * 1.1f
            bits += Bit(
                x = fx, y = fy, vx = cos(a) * speed * 0.6f, vy = sin(a) * speed - 0.9f,
                rot = Random.nextFloat() * 360f, spin = (Random.nextFloat() - 0.5f) * 900f,
                w = 6f + Random.nextFloat() * 8f, h = 10f + Random.nextFloat() * 10f,
                color = colors[it % colors.size], life = 2.4f + Random.nextFloat() * 1.2f,
            )
        }
        generation++
    }
}

@Composable
fun ConfettiLayer(c: Confetti) {
    LaunchedEffect(c.generation) {
        var last = 0L
        while (c.bits.isNotEmpty()) {
            withFrameNanos { t ->
                val dt = if (last == 0L) 0.016f else ((t - last) / 1e9f).coerceAtMost(0.05f)
                last = t
                val it = c.bits.iterator()
                while (it.hasNext()) {
                    val b = it.next()
                    b.vy += 1.6f * dt
                    b.vx *= (1f - 0.9f * dt)
                    b.x += b.vx * dt
                    b.y += b.vy * dt
                    b.rot += b.spin * dt
                    b.life -= dt
                    if (b.life <= 0f || b.y > 1.2f) it.remove()
                }
                c.frame = t
            }
        }
    }
    Canvas(Modifier.fillMaxSize()) {
        c.frame // read so each frame redraws
        for (b in c.bits) {
            val p = Offset(b.x * size.width, b.y * size.height)
            rotate(b.rot, p) {
                drawRect(
                    color = b.color.copy(alpha = b.life.coerceIn(0f, 1f)),
                    topLeft = Offset(p.x - b.w / 2, p.y - b.h / 2),
                    size = Size(b.w, b.h * (0.35f + 0.65f * kotlin.math.abs(sin(b.rot / 57f)))),
                )
            }
        }
    }
}

// ---------- the crowd backdrop ----------

/**
 * A stadium of dots receding to the horizon that breathes, twinkles and jumps with [energy] (0..1).
 * Drawn on one canvas, ~400 dots, cheap enough for any phone.
 */
@Composable
fun CrowdBackdrop(energy: Float, tint: Color = CP.Volt, modifier: Modifier = Modifier) {
    val t = rememberSeconds()
    val seeds = remember { FloatArray(520) { Random.nextFloat() } }
    Canvas(modifier.fillMaxSize()) {
        // Glow from the stage.
        drawRect(Brush.radialGradient(listOf(tint.copy(alpha = 0.10f + 0.12f * energy), Color.Transparent), center = Offset(size.width / 2, size.height * 0.08f), radius = size.width * 1.1f))
        val rows = 13
        var k = 0
        for (r in 0 until rows) {
            val depth = r / (rows - 1f) // 0 far, 1 near
            val y = size.height * (0.56f + 0.46f * depth * depth)
            val cols = (14 + r * 3)
            val spread = size.width * (0.55f + 0.75f * depth)
            val radius = 1.2f + 3.6f * depth
            for (c in 0 until cols) {
                val s = seeds[k % seeds.size]; k++
                val x = size.width / 2 + (c / (cols - 1f) - 0.5f) * spread + (s - 0.5f) * 10f
                val jump = max(0f, sin(t * (5f + s * 4f) + s * 40f)) * energy * 14f * depth
                val tw = 0.35f + 0.65f * (0.5f + 0.5f * sin(t * (1.3f + s * 2.2f) + s * 90f))
                val color = when {
                    s < 0.05f -> CP.Hot
                    s < 0.10f -> CP.Sky
                    else -> tint
                }
                drawCircle(color.copy(alpha = (0.08f + 0.25f * depth) * tw * (0.6f + 0.8f * energy)).coerceAlpha(), radius, Offset(x, y - jump))
            }
        }
        // Fade into the ink at the top so content stays readable.
        drawRect(Brush.verticalGradient(listOf(CP.Ink.copy(alpha = 0.0f), CP.Ink.copy(alpha = 0.55f)), startY = size.height, endY = 0f))
    }
}

private fun Color.coerceAlpha() = copy(alpha = alpha.coerceIn(0f, 1f))
