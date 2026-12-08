package app.crowdplay.live.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

/** The site's palette (web/src/app/globals.css), so phone and web feel like one product. */
object CP {
    val Ink = Color(0xFF07070A)
    val Ink2 = Color(0xFF0F0F15)
    val Ink3 = Color(0xFF17171F)
    val Line = Color(0xFF262632)
    val Mute = Color(0xFF8A8A9C)
    val Paper = Color(0xFFF4F1EA)
    val Volt = Color(0xFFD7FF3A)
    val Hot = Color(0xFFFF3D7F)
    val Sky = Color(0xFF38E1FF)
    val Sun = Color(0xFFFFB020)

    val Iris = Brush.linearGradient(listOf(Hot, Sun, Volt, Sky))

    fun glyph(name: String?): Color = when (name) {
        "volt" -> Volt
        "sky" -> Sky
        "hot" -> Hot
        "sun" -> Sun
        else -> Paper
    }
}

object Type {
    val Display = TextStyle(fontFamily = FontFamily.SansSerif, fontWeight = FontWeight.Black, color = CP.Paper, letterSpacing = (-0.5).sp)
    val Mono = TextStyle(fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Medium, color = CP.Mute, fontSize = 11.sp, letterSpacing = 1.5.sp)
    val Body = TextStyle(fontFamily = FontFamily.SansSerif, fontWeight = FontWeight.Normal, color = CP.Mute, fontSize = 15.sp, lineHeight = 21.sp)
}

/** Feel for every moment. Android implements it with the vibrator; previews use [NoHaptics]. */
interface Haptics {
    fun tick() {}
    fun click() {}
    fun heavy() {}
    fun go() {}
    fun success() {}
    fun fail() {}
    fun win() {}
    fun quake() {}
    /** A continuous low rumble while a finger holds the Million Button. */
    fun rumble(on: Boolean) {}
}

object NoHaptics : Haptics

val LocalHaptics = staticCompositionLocalOf<Haptics> { NoHaptics }

@Composable
fun CrowdplayTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = CP.Volt, onPrimary = CP.Ink, secondary = CP.Hot, background = CP.Ink, surface = CP.Ink2,
            onBackground = CP.Paper, onSurface = CP.Paper, outline = CP.Line,
        ),
        content = content,
    )
}
