package app.crowdplay.live

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull

/** Small, forgiving readers for server frames: a missing or null field is just null. */
internal fun JsonObject.el(k: String): JsonElement? = this[k]?.takeUnless { it is JsonNull }

internal fun JsonObject.str(k: String): String? = (el(k) as? JsonPrimitive)?.contentOrNull

internal fun JsonObject.num(k: String): Double? = (el(k) as? JsonPrimitive)?.let { it.doubleOrNull ?: it.booleanOrNull?.let { b -> if (b) 1.0 else 0.0 } }

internal fun JsonObject.int(k: String): Int? = num(k)?.toInt()

internal fun JsonObject.long(k: String): Long? = num(k)?.toLong()

internal fun JsonObject.bool(k: String): Boolean? = (el(k) as? JsonPrimitive)?.let { it.booleanOrNull ?: it.doubleOrNull?.let { d -> d != 0.0 } }

internal fun JsonObject.obj(k: String): JsonObject? = el(k) as? JsonObject

internal fun JsonObject.arr(k: String): JsonArray? = el(k) as? JsonArray

internal fun JsonArray.objs(): List<JsonObject> = mapNotNull { it as? JsonObject }

internal fun JsonArray.ints(): List<Int> = mapNotNull { (it as? JsonPrimitive)?.doubleOrNull?.toInt() }

internal fun JsonArray.strs(): List<String> = mapNotNull { (it as? JsonPrimitive)?.contentOrNull }
