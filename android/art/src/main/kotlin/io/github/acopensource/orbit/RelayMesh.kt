package io.github.acopensource.orbit

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

internal object RelayMesh {
    fun vertices(): FloatArray = Mesh().run {
        hull()
        arrays()
        reflector()
        centered()
    }

    private const val WHITE = 0xEEEFE9
    private const val SILVER = 0xB2C3D7
    private const val STEEL = 0x64798E
    private const val CARBON = 0x253044
    private const val BLACK = 0x101931
    private const val GOLD = 0xF7AF38
    private const val BRASS = 0xAE5E16
    private const val COPPER = 0xEB7831

    private class V(val x: Float, val y: Float, val z: Float) {
        operator fun plus(b: V) = V(x + b.x, y + b.y, z + b.z)
        operator fun minus(b: V) = V(x - b.x, y - b.y, z - b.z)
        operator fun times(s: Float) = V(x * s, y * s, z * s)
        fun cross(b: V) = V(y * b.z - z * b.y, z * b.x - x * b.z, x * b.y - y * b.x)
        fun unit() = this * (1f / sqrt(x * x + y * y + z * z))
    }

    private val X = V(1f, 0f, 0f)
    private val Y = V(0f, 1f, 0f)
    private val Z = V(0f, 0f, 1f)
    private val sides = floatArrayOf(-1f, 1f)

    private class Ring(
        val r: Float,
        val h: Float,
        val color: Int,
        val glow: Float = 0f,
        val slope: Float? = null
    )

    private class Mesh {
        private val data = FloatArray(7500 * 30)
        private var size = 0

        fun centered(): FloatArray {
            val result = data.copyOf(size)
            for (axis in 0..2) {
                var low = data[axis]
                var high = data[axis]
                for (i in axis until size step 10) {
                    low = minOf(low, data[i])
                    high = maxOf(high, data[i])
                }
                val midpoint = (low + high) * .5f
                for (i in axis until size step 10) result[i] -= midpoint
            }
            return result
        }

        private fun vertex(p: V, n: V, color: Int, glow: Float = 0f) {
            data[size++] = p.x
            data[size++] = p.y
            data[size++] = p.z
            data[size++] = n.x
            data[size++] = n.y
            data[size++] = n.z
            data[size++] = (color shr 16 and 255) / 255f
            data[size++] = (color shr 8 and 255) / 255f
            data[size++] = (color and 255) / 255f
            data[size++] = glow
        }

        private fun tri(a: V, b: V, c: V, color: Int, n: V = (b - a).cross(c - a).unit()) {
            vertex(a, n, color)
            vertex(b, n, color)
            vertex(c, n, color)
        }

        private fun face(p: V, u: V, v: V, color: Int) {
            val a = p - u - v
            val b = p + u - v
            val c = p + u + v
            val d = p - u + v
            val n = u.cross(v).unit()
            tri(a, b, c, color, n)
            tri(a, c, d, color, n)
        }

        private fun block(p: V, u: V, v: V, w: V, color: Int) {
            face(p + u, v, w, color)
            face(p - u, w, v, color)
            face(p + v, w, u, color)
            face(p - v, u, w, color)
            face(p + w, u, v, color)
            face(p - w, v, u, color)
        }

        private fun box(p: V, x: Float, y: Float, z: Float, color: Int) =
            block(p, X * x, Y * y, Z * z, color)

        private fun rod(a: V, b: V, r: Float, color: Int, steps: Int = 5) {
            val z = (b - a).unit()
            val x = (if (abs(z.y) < .9f) Y else Z).cross(z).unit()
            val y = z.cross(x)
            var prev = x * r
            repeat(steps) {
                val angle = (it + 1) * 2.0 * PI / steps
                val next = x * (r * cos(angle).toFloat()) + y * (r * sin(angle).toFloat())
                val n = (prev + next).unit()
                tri(a + prev, a + next, b + next, color, n)
                tri(a + prev, b + next, b + prev, color, n)
                prev = next
            }
        }

        private fun lathe(p: V, axis: V, steps: Int, vararg rings: Ring) {
            val x = (if (abs(axis.y) < .9f) Y else Z).cross(axis).unit()
            val y = axis.cross(x)
            var u = x
            repeat(steps) {
                val angle = (it + 1) * 2.0 * PI / steps
                val v = x * cos(angle).toFloat() + y * sin(angle).toFloat()
                for (j in 1 until rings.size) {
                    val a = rings[j - 1]
                    val b = rings[j]
                    val centerA = p + axis * a.h
                    val centerB = p + axis * b.h
                    val dr = b.r - a.r
                    val dh = b.h - a.h
                    val m = (u * dh - axis * dr).unit()
                    val n = (v * dh - axis * dr).unit()
                    val ma = a.slope?.let { (axis - u * it).unit() } ?: m
                    val na = a.slope?.let { (axis - v * it).unit() } ?: n
                    val mb = b.slope?.let { (axis - u * it).unit() } ?: m
                    val nb = b.slope?.let { (axis - v * it).unit() } ?: n
                    val au = centerA + u * a.r
                    val bv = centerB + v * b.r
                    if (a.r > 0f) {
                        vertex(au, ma, b.color, b.glow)
                        vertex(centerA + v * a.r, na, b.color, b.glow)
                        vertex(bv, nb, b.color, b.glow)
                    }
                    if (b.r > 0f) {
                        vertex(au, ma, b.color, b.glow)
                        vertex(bv, nb, b.color, b.glow)
                        vertex(centerB + u * b.r, mb, b.color, b.glow)
                    }
                }
                u = v
            }
        }

        fun hull() {
            val corners = arrayOf(
                V(-.101f, 0f, .125f), V(.101f, 0f, .125f), V(.146f, 0f, .08f), V(.146f, 0f, -.08f),
                V(.101f, 0f, -.125f), V(-.101f, 0f, -.125f), V(-.146f, 0f, -.08f), V(-.146f, 0f, .08f)
            )
            val foil = intArrayOf(0xEA9F1B, 0xFFC753, GOLD, 0xF0A628, 0xDB8E13, 0xFFDC63, 0xF9BE42)
            val levels = floatArrayOf(-.161f, -.146f, -.118f, -.11f, .073f, .083f, .132f, .143f)
            val colors = intArrayOf(STEEL, WHITE, CARBON, GOLD, CARBON, WHITE, SILVER)
            for (i in corners.indices) {
                val a = corners[i]
                val b = corners[(i + 1) % 8]
                val n = (b - a).cross(Y).unit()
                tri(Y * .143f, a + Y * .143f, b + Y * .143f, WHITE)
                tri(Y * -.161f, b - Y * .161f, a - Y * .161f, STEEL)
                for (j in colors.indices) {
                    val lo = levels[j]
                    val hi = levels[j + 1]
                    if (j != 3) {
                        face((a + b + Y * (lo + hi)) * .5f, (b - a) * .5f, Y * ((hi - lo) * .5f), colors[j])
                        continue
                    }
                    val columns = if (i % 2 == 0) 6 else 2
                    for (row in 0..4) for (col in 0 until columns) {
                        val index = (i * 97 + row * 31 + col * 13 + 17).let { (it * it * 3 + 47 * it) % 673 }
                        val u = (b - a) * (1f / columns)
                        val v = Y * ((hi - lo) / 5f)
                        val p = a + Y * lo + u * col.toFloat() + v * row.toFloat()
                        val peak = p + u * (.13f + index % 5 * .18f) + v * (.21f + index % 3 * .29f) +
                            n * (.001f + index % 4 * .0016f)
                        tri(p, p + u, peak, foil[index % 7])
                        tri(p + u, p + u + v, peak, foil[(index + 3) % 7])
                        tri(p + u + v, p + v, peak, foil[(index + 4) % 7])
                        tri(p + v, p, peak, foil[(index + 1) % 7])
                    }
                }
                rod(a - Y * .16f, a + Y * .142f, .005f, SILVER)
            }
            for (s in sides) {
                box(V(s * .068f, .107f, .126f), .027f, .012f, .002f, CARBON)
                repeat(3) {
                    val led = V(s * (.05f + it * .018f), .107f, .129f)
                    box(led, .0055f, .006f, .002f, if (it == 0) COPPER else 0x48CFED)
                }
                repeat(6) {
                    box(V(.147f * s, .107f, (it - 2.5f) * .021f), .002f, .013f, .005f, STEEL)
                }
                box(V(s * .085f, -.025f, -.133f), .009f, .089f, .009f, WHITE)
                val root = V(s * .102f, -.154f, -.036f)
                val tip = root + V(s * .129f, -.163f, -.095f)
                rod(root, tip, .0032f, SILVER)
                rod(root, root + (tip - root) * .27f, .009f, CARBON)
                box(tip, .005f, .005f, .005f, GOLD)
                val nozzle = V(s * .095f, -.156f, .067f)
                val thrust = V(s * .34f, -.91f, .24f).unit()
                lathe(nozzle, thrust, 10,
                    Ring(.024f, 0f, CARBON), Ring(.023f, .019f, STEEL), Ring(.014f, .023f, BRASS),
                    Ring(.014f, .034f, GOLD), Ring(.026f, .061f, CARBON), Ring(.02f, .061f, SILVER),
                    Ring(0f, .034f, BLACK))
            }
            box(V(0f, -.02f, -.137f), .074f, .078f, .008f, CARBON)
            repeat(8) {
                block(V(0f, -.085f + it * .018f, -.147f), X * .07f,
                    V(0f, .006f, -.005f), V(0f, .002f, .0024f), SILVER)
            }
            lathe(V(0f, -.019f, .125f), Z, 20,
                Ring(.084f, 0f, STEEL), Ring(.084f, .016f, CARBON), Ring(.076f, .024f, SILVER),
                Ring(.071f, .049f, WHITE), Ring(.067f, .056f, STEEL), Ring(.061f, .056f, GOLD),
                Ring(.061f, .074f, CARBON), Ring(.046f, .074f, SILVER), Ring(.046f, .063f, BLACK),
                Ring(.038f, .063f, 0x3774A9), Ring(.026f, .068f, 0x144977), Ring(.012f, .07f, 0x0D284C),
                Ring(0f, .07f, 0x64E7FF, .72f))
            repeat(8) {
                val a = PI * it / 4
                val center = V(.053f * cos(a).toFloat(), -.019f + .053f * sin(a).toFloat(), .199f)
                lathe(center, Z, 6, Ring(.004f, 0f, CARBON), Ring(.004f, .003f, BLACK), Ring(0f, .003f, STEEL))
            }
            lathe(Y * -.16f, Y * -1f, 16,
                Ring(.065f, 0f, STEEL), Ring(.059f, .02f, CARBON), Ring(.043f, .02f, WHITE),
                Ring(.038f, .036f, BRASS), Ring(.04f, .048f, GOLD), Ring(.073f, .105f, STEEL),
                Ring(.073f, .114f, SILVER), Ring(.065f, .114f, CARBON), Ring(.033f, .048f, BLACK),
                Ring(0f, .048f, 0x183649))
            val mast = V(-.101f, .136f, -.055f)
            val top = mast + V(-.115f, .227f, -.031f)
            val pole = (top - mast).unit()
            rod(mast, top, .005f, WHITE, 6)
            rod(mast, mast + pole * .076f, .011f, STEEL, 6)
            repeat(4) {
                val p = top - pole * (.034f + it * .028f)
                val arm = V(.94f, .36f, .25f) * (.026f + it * .0085f)
                rod(p - arm, p + arm, .0028f, SILVER)
            }
            lathe(top, pole, 10, Ring(.012f, -.013f, CARBON), Ring(.012f, -.003f, GOLD),
                Ring(.016f, 0f, CARBON), Ring(.016f, .011f, 0xFF5525, .94f),
                Ring(.009f, .018f, 0xFFB864, 1f), Ring(0f, .02f, 0xFFF6CD, 1f))
        }

        fun arrays() {
            val up = V(0f, .984f, .178f).unit()
            val normal = X.cross(up)
            val palette = intArrayOf(0x10358C, 0x153DA0, 0x143284, 0x1D4BA7, 0x12368E, 0x173FA7)
            for (s in sides) {
                val base = V(0f, -.016f, -.018f)
                val shaft = X * s
                lathe(base, shaft, 10, Ring(.048f, .141f, STEEL), Ring(.048f, .166f, WHITE),
                    Ring(.034f, .166f, CARBON), Ring(.034f, .196f, GOLD), Ring(.019f, .196f, STEEL),
                    Ring(.019f, .294f, CARBON))
                for (j in sides) {
                    val p = base + shaft * .186f + up * (j * .017f)
                    val q = base + shaft * .289f + up * (j * .113f)
                    rod(p, q, .007f, SILVER)
                    rod(base + shaft * .281f, p + (q - p) * .66f, .004f, GOLD)
                    rod(base + shaft * .283f, q, .005f, WHITE)
                    val cable = base + shaft * .269f + up * (.032f * j) + normal * .013f
                    rod(base + shaft * .19f + normal * .025f, cable, .0037f, COPPER)
                    rod(cable, base + shaft * .291f + up * (.063f * j), .0037f, COPPER)
                }
                repeat(3) { i ->
                    val p = base + shaft * (.401f + .242f * i)
                    block(p, X * .115f, up * .155f, normal * .006f, BLACK)
                    for (j in sides) {
                        block(p + X * (.111f * j), X * .004f, up * .155f, normal * .009f, SILVER)
                        block(p + up * (.151f * j), X * .107f, up * .004f, normal * .009f, WHITE)
                        if (i != 2) {
                            val joint = p + shaft * .121f + up * (.103f * j)
                            block(joint, X * .012f, up * .018f, normal * .01f, STEEL)
                            rod(joint - up * .021f, joint + up * .021f, .01f, GOLD)
                        }
                        val rear = p - normal * .008f
                        rod(rear + X * .108f + up * (.147f * j), rear - X * .108f - up * (.147f * j), .004f, STEEL)
                    }
                    face(p - normal * .0066f, up * .119f, X * .082f, 0x344968)
                    block(p - normal * .013f, X * .018f, up * .024f, normal * .007f, SILVER)
                    block(p - normal * .021f, X * .014f, up * .011f, normal * .003f, GOLD)
                    for (j in sides) {
                        val rear = p - normal * .011f + up * (.007f * j)
                        rod(rear - X * .108f, rear + X * .108f, .003f, if (j > 0f) BRASS else STEEL)
                    }
                    for (row in 0..5) for (col in 0..3) {
                        val c = p + X * ((col - 1.5f) * .053f) + up * ((row - 2.5f) * .049f) + normal * .0066f
                        val color = palette[(i * 17 + row * 5 + col * 3 + row * col) % palette.size]
                        val u = X * .025f
                        val v = up * .023f
                        val a = X * .02f
                        val b = up * .018f
                        face(c, a, v, color)
                        for (k in sides) {
                            val m = c + a * k
                            val n = c + u * k
                            tri(m - v * k, n - b * k, n + b * k, color, normal)
                            tri(m - v * k, n + b * k, m + v * k, color, normal)
                        }
                    }
                    repeat(4) {
                        val x = p + X * ((it - 1.5f) * .053f) + normal * .0072f
                        face(x, X * .00115f, up * .146f, 0x7AA8D4)
                    }
                    repeat(5) {
                        val y = p + up * ((it - 2f) * .049f) + normal * .0071f
                        face(y, X * .106f, up * .00115f, 0x6485A9)
                    }
                }
            }
        }

        fun reflector() {
            val p = V(.075f, .265f, .067f)
            val axis = V(.53f, .56f, .64f).unit()
            val u = Y.cross(axis).unit()
            val v = axis.cross(u)
            val pivot = p - axis * .053f
            for (s in sides) {
                val hub = pivot + u * (.047f * s)
                rod(V(.077f * s, .136f, -.052f), hub, .013f, STEEL)
                rod(V(.077f * s, .136f, .084f), hub, .011f, WHITE)
            }
            lathe(pivot, u, 12, Ring(0f, -.067f, GOLD), Ring(.026f, -.067f, GOLD),
                Ring(.026f, -.056f, STEEL), Ring(.032f, -.056f, WHITE), Ring(.032f, .056f, CARBON),
                Ring(.026f, .056f, WHITE), Ring(.026f, .067f, STEEL), Ring(0f, .067f, GOLD))
            lathe(p, axis, 32,
                Ring(.03f, -.056f, WHITE), Ring(.045f, -.022f, GOLD),
                Ring(.083f, -.003f, STEEL), Ring(.124f, .012f, SILVER), Ring(.165f, .032f, STEEL),
                Ring(.168f, .035f, CARBON), Ring(.168f, .044f, GOLD), Ring(.162f, .046f, WHITE),
                Ring(.123f, .026f, 0xE8EFF5, slope = .425f), Ring(.082f, .0115f, 0xDFE7F1, slope = .282f),
                Ring(.041f, .0029f, 0xD5DFED, slope = .141f), Ring(0f, 0f, 0xCFDCEA, slope = 0f))
            repeat(12) {
                val angle = it * PI / 6
                val radial = u * cos(angle).toFloat() + v * sin(angle).toFloat()
                val rim = p + radial * .161f + axis * .035f
                val bend = p + radial * .092f - axis * .003f
                rod(p + radial * .033f - axis * .025f, bend, .0036f, CARBON, 4)
                rod(bend, rim, .0036f, CARBON, 4)
                if (it % 4 == 0) {
                    rod(rim + axis * .009f, p + axis * .159f + radial * .011f, .0044f, CARBON)
                }
            }
            lathe(p, axis, 12, Ring(0f, .138f, BLACK), Ring(.026f, .138f, BLACK),
                Ring(.026f, .145f, GOLD), Ring(.015f, .161f, BRASS), Ring(.015f, .177f, GOLD),
                Ring(.009f, .178f, CARBON), Ring(0f, .18f, 0x86F5FF, .8f))
        }
    }
}
