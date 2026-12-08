package app.crowdplay.live

import android.content.Context

/** Guest token and display name, kept between launches. */
class Prefs(context: Context) : TokenStore {
    private val sp = context.getSharedPreferences("crowdplay", Context.MODE_PRIVATE)

    override var token: String?
        get() = sp.getString("token", null)
        set(v) = sp.edit().putString("token", v).apply()

    var name: String?
        get() = sp.getString("name", null)
        set(v) = sp.edit().putString("name", v).apply()
}
