package io.github.acopensource.orbit

import kotlin.math.*

internal data class V(val x: Float, val y: Float, val z: Float) {
    operator fun plus(v: V) = V(x+v.x, y+v.y, z+v.z)
    operator fun minus(v: V) = V(x-v.x, y-v.y, z-v.z)
    operator fun times(k: Float) = V(x*k, y*k, z*k)
    fun dot(v: V) = x*v.x+y*v.y+z*v.z
    fun cross(v: V) = V(y*v.z-z*v.y,z*v.x-x*v.z,x*v.y-y*v.x)
    val length get() = sqrt(dot(this))
    fun normalized() = this*(1f/length)
    companion object {
        val ZERO = V(0f,0f,0f)
        val UP = V(0f,1f,0f)
    }
}

internal fun Float.unit() = coerceIn(0f, 1f)
internal fun mix(a: Float, b: Float, t: Float) = a + (b-a)*t
internal fun smooth(a: Float, b: Float, x: Float): Float {
    val t = ((x-a)/(b-a)).unit()
    return t*t*(3-2*t)
}
