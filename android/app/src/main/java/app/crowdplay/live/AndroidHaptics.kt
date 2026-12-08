package app.crowdplay.live

import android.content.Context
import android.media.AudioAttributes
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import app.crowdplay.live.ui.Haptics

/**
 * Haptics tuned per moment: crisp ticks for votes, a heavy thud when the field is cut,
 * a rising swell when you win, and a low rumble while you hold the Million Button.
 * Uses rich primitives where the phone has them (Pixel, Samsung S-series) and falls back to waveforms.
 */
class AndroidHaptics(context: Context) : Haptics {
    private val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= 31) {
        (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
    } else {
        @Suppress("DEPRECATION")
        context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
    }
    private val amp = vibrator?.hasAmplitudeControl() == true
    private val attrs = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
    private var rumbling = false

    private fun play(effect: VibrationEffect) {
        val v = vibrator ?: return
        if (!v.hasVibrator()) return
        @Suppress("DEPRECATION")
        v.vibrate(effect, attrs)
    }

    private fun predefined(id: Int, fallbackMs: Long, fallbackAmp: Int) {
        if (rumbling) return
        play(
            if (Build.VERSION.SDK_INT >= 29) VibrationEffect.createPredefined(id)
            else VibrationEffect.createOneShot(fallbackMs, if (amp) fallbackAmp else VibrationEffect.DEFAULT_AMPLITUDE),
        )
    }

    private fun wave(timings: LongArray, amps: IntArray, repeat: Int = -1) {
        play(if (amp) VibrationEffect.createWaveform(timings, amps, repeat) else VibrationEffect.createWaveform(timings, repeat))
    }

    /** Rich composition where supported (Android 11+ with primitive support). */
    private fun compose(vararg prims: Pair<Int, Float>): Boolean {
        if (Build.VERSION.SDK_INT < 30) return false
        val v = vibrator ?: return false
        if (!v.areAllPrimitivesSupported(*prims.map { it.first }.toIntArray())) return false
        val c = VibrationEffect.startComposition()
        prims.forEach { (p, s) -> c.addPrimitive(p, s) }
        play(c.compose())
        return true
    }

    override fun tick() = predefined(EFFECT_TICK, 12, 90)
    override fun click() = predefined(EFFECT_CLICK, 22, 180)
    override fun heavy() = predefined(EFFECT_HEAVY_CLICK, 40, 255)

    override fun go() {
        if (!compose(PRIM_CLICK to 1f, PRIM_THUD to 0.8f)) wave(longArrayOf(0, 30, 40, 50), intArrayOf(0, 255, 0, 200))
    }

    override fun success() {
        if (!compose(PRIM_TICK to 0.6f, PRIM_CLICK to 1f)) wave(longArrayOf(0, 20, 60, 30), intArrayOf(0, 160, 0, 255))
    }

    override fun fail() {
        if (!compose(PRIM_THUD to 1f, PRIM_THUD to 0.6f)) wave(longArrayOf(0, 120, 60, 220), intArrayOf(0, 255, 0, 160))
    }

    override fun win() {
        if (!compose(PRIM_SLOW_RISE to 1f, PRIM_CLICK to 1f, PRIM_CLICK to 0.8f, PRIM_CLICK to 1f)) {
            wave(longArrayOf(0, 60, 40, 60, 40, 60, 40, 300), intArrayOf(0, 120, 0, 180, 0, 230, 0, 255))
        }
    }

    override fun quake() {
        wave(longArrayOf(0, 80, 30, 120, 30, 90, 20, 160, 40, 110), intArrayOf(0, 255, 40, 220, 30, 255, 20, 200, 60, 255))
    }

    override fun rumble(on: Boolean) {
        if (on == rumbling) return
        rumbling = on
        if (on) wave(longArrayOf(0, 60, 40), intArrayOf(0, 45, 18), repeat = 1)
        else vibrator?.cancel()
    }

    @Suppress("InlinedApi")
    private companion object {
        // Compile-time constants, so they are safe on minSdk 26; their use is gated by SDK checks above.
        const val EFFECT_CLICK = VibrationEffect.EFFECT_CLICK
        const val EFFECT_TICK = VibrationEffect.EFFECT_TICK
        const val EFFECT_HEAVY_CLICK = VibrationEffect.EFFECT_HEAVY_CLICK
        const val PRIM_CLICK = VibrationEffect.Composition.PRIMITIVE_CLICK
        const val PRIM_THUD = VibrationEffect.Composition.PRIMITIVE_THUD
        const val PRIM_SLOW_RISE = VibrationEffect.Composition.PRIMITIVE_SLOW_RISE
        const val PRIM_TICK = VibrationEffect.Composition.PRIMITIVE_TICK
    }
}
