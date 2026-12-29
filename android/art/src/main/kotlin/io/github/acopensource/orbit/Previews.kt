package io.github.acopensource.orbit

import java.awt.image.BufferedImage
import java.io.File
import javax.imageio.ImageIO
import kotlin.math.*

private fun Double.sat() = coerceIn(0.0, 1.0)
private fun smooth(a: Double, b: Double, x: Double): Double {
    val t = ((x - a) / (b - a)).sat()
    return t * t * (3 - 2 * t)
}

private class Ray(val x: Double, val y: Double, val z: Double) {
    operator fun plus(p: Ray) = Ray(x + p.x, y + p.y, z + p.z)
    operator fun times(s: Double) = Ray(x * s, y * s, z * s)
    fun dot(p: Ray) = x * p.x + y * p.y + z * p.z
    fun length() = sqrt(dot(this))
    fun unit() = this * (1 / length())
    fun mix(p: Ray, t: Double) = this * (1 - t) + p * t
}

private class SurfaceMap(file: File) {
    private val pixels = ImageIO.read(file).getRGB(0, 0, 2048, 1024, null, 0, 2048)
    private fun sample(u: Double, v: Double) =
        pixels[(v * 1024).toInt().coerceIn(0, 1023) * 2048 + (floor(u * 2048).toInt() and 2047)]
    fun value(u: Double, v: Double) = (sample(u, v) shr 8 and 255) / 255.0
    fun color(u: Double, v: Double): Ray {
        val rgb = sample(u, v)
        return Ray((rgb shr 16 and 255) / 255.0, (rgb shr 8 and 255) / 255.0, (rgb and 255) / 255.0)
    }
}

private class Disc(
    val name: String, val radius: Double, light: Ray, val tint: Ray,
    roll: Double, pole: Double, val longitude: Double
) {
    private val axis = Ray(-sin(roll) * cos(pole), cos(roll) * cos(pole), sin(pole))
    private val east = Ray(cos(roll), sin(roll), 0.0)
    private val center = Ray(sin(roll) * sin(pole), -cos(roll) * sin(pole), cos(pole))
    private val key = light.unit()
    private val half = (key + Ray(0.0, 0.0, 1.0)).unit()
    private val slope = axis.dot(key)

    fun bake(maps: File, out: File) {
        val map = SurfaceMap(File(maps, if (name == "earth") "earth_daymap.jpg" else "$name.jpg"))
        val clouds = if (name == "earth") SurfaceMap(File(maps, "earth_clouds.jpg")) else null
        val rings = if (name == "saturn") ImageIO.read(File(maps, "saturn_ring_alpha.png")) else null
        fun belt(r: Double): Int {
            val f = (r - 1.116) / .902
            return if (f in 0.02..0.99) rings!!.getRGB((f * 2048).toInt(), rings.height / 2) else 0
        }
        fun ground(n: Ray): Ray {
            val day = n.dot(key)
            var sun = (.5 * (day + sqrt(day * day + .008))).pow(.72)
            val u = .5 + (atan2(n.dot(east), n.dot(center)) + longitude) / (2 * PI)
            val v = .5 - asin(n.dot(axis).coerceIn(-1.0, 1.0)) / PI
            val c = map.color(u, v)
            val color = when (name) {
                "saturn" -> {
                    val surface = n + axis * (-.092 * n.dot(axis))
                    val along = -surface.dot(axis) / slope
                    if (along > 0) sun *= 1 - .91 * (belt((surface + key * along).length()) ushr 24) / 255
                    val bounce = (1 - abs(n.dot(axis))).pow(3) * (-day).sat()
                    val cloud = Ray(.43, .227, .122).mix(Ray(1.16, 1.07, .89), smooth(.48, .95, c.y))
                    val bands = cloud.mix(c, .42)
                    val pole = bands.mix(Ray(.52 * bands.x, .72 * bands.y, .92 * bands.z),
                        smooth(.75, 1.0, abs(n.dot(axis))))
                    pole * (.066 + 1.03 * sun + .14 * bounce) + Ray(.004, .012, .025)
                }
                "mars" -> {
                    val ridge = ((c.x - map.color(u + .0014, v - .002).x) * 1.4).coerceIn(-.15, .17)
                    val rust = Ray(c.x.pow(1.38) * 1.38, c.y.pow(1.52) * 1.49, c.z.pow(1.46) * 1.21)
                    (rust + Ray(1.0, .83, .7) * ridge) * (.076 + 1.11 * sun) + Ray(.019, .008, .01)
                }
                "earth" -> {
                    val ocean = smooth(.03, .17, c.z - c.y)
                    val glint = half.dot(n).sat().pow(94)
                    val water = Ray(c.x * .49, c.y * 1.47, c.z * 1.64) + Ray(.76, .79, .71) * glint
                    val land = c.mix(water, ocean)
                    val shadow = clouds!!.value(u + .011, v - .002)
                    val cloud = clouds.value(u + .014, v).pow(1.19)
                    val daylight = (land * (1 - .7 * shadow)).mix(Ray(.99, 1.07, 1.13), cloud)
                    daylight * (.041 + 1.24 * sun) + Ray(.002, .012, .034)
                }
                else -> {
                    val relief = map.value(u + .001, v - .0015) - c.y
                    val albedo = ((c.y - .32) * 1.58 + .34).coerceIn(.07, 1.15)
                    val craters = (1 + relief * 2.2).coerceIn(.56, 1.48)
                    return Ray(.062, .088, .139).mix(Ray(1.09, 1.075, 1.045), sun) * (albedo * craters)
                }
            }
            val rim = 1 - n.z.sat()
            return color + tint * ((.064 + sun) * (.32 * rim * rim + .8 * rim.pow(4))) +
                Ray(.83, .9, 1.0) * (rim.pow(8) * sun * .53)
        }

        fun eclipse(x: Double, y: Double, r: Double): Ray {
            val occult = hypot(x - .053, y + .036) / .889
            val angle = atan2(y, x)
            val glint = exp(-13 * hypot(x + .83, y - .558))
            if (occult < 1) return Ray(.004, .008, .016) +
                Ray(.245, .064, .013) * (occult.pow(29) * (1.2 - .45 * x)) + Ray(.88, .4, .14) * glint
            if (r < 1) {
                val flux = map.value(.5 + atan2(x, sqrt(1 - r * r)) / (2 * PI), .5 - asin(y) / PI)
                return Ray(1.4, .27, .021).mix(Ray(1.56, 1.28, .72), smooth(.16, .83, flux)) +
                    Ray(.75, .58, .42) * glint
            }
            val h = r - 1
            val u = angle / (2 * PI) + .073 * h * sin(5 * angle + 2 * h)
            val plume = map.value(u, .52 + h * .155)
            val heat = map.value(2 * u + .02 * h, .33 + h * .57)
            val reach = .027 + .105 * plume.pow(3) + .042 * heat.pow(3)
            val flare = max(0.0, cos(5 * angle + .3)).pow(8) * .14
            val fire = Ray(1.53, .35, .047) * (exp(-h / reach) * (.52 + heat)) +
                Ray(.49, .24, .09) * exp(-h / (.073 + flare)) * (.52 + .65 * plume) +
                Ray(1.22, 1.09, .63) * exp(-h * 55) + Ray(1.1, .91, .68) * glint
            return (fire + Ray(.32, .081, .012) * exp(-h * 5)) * (1 - smooth(.23, .57, h))
        }

        val size = 288
        val image = BufferedImage(size, size, BufferedImage.TYPE_INT_ARGB)
        val samples = 3
        for (j in 0 until size) for (i in 0 until size) {
            var red = 0.0
            var green = 0.0
            var blue = 0.0
            var alpha = 0.0
            for (a in 0 until samples) for (b in 0 until samples) {
                val x = ((i + (a + .5) / samples) / size - .5) / radius
                val y = (.5 - (j + (b + .5) / samples) / size) / radius
                val flat = if (rings == null) 0.0 else .1013
                val origin = Ray(x, y, 0.0)
                val ph = origin + axis * (flat * origin.dot(axis))
                val along = Ray(0.0, 0.0, 1.0) + axis * (flat * axis.z)
                val length = along.length()
                val view = along * (1.0 / length)
                val shift = ph.dot(view)
                val tangent = ph + view * -shift
                val r = tangent.length()
                val face = if (r < 1) (sqrt(1 - r * r) - shift) / length else -10.0
                var color = when {
                    name == "sun" -> eclipse(x, y, r)
                    r < 1 -> ground(ph + along * face)
                    else -> {
                        val h = r - 1
                        val day = ((x * key.x + y * key.y) / r + .09).sat()
                        tint * (day * (.16 * exp(-12 * h) + .86 * exp(-54 * h)) * (1 - smooth(.22, .4, h)))
                    }
                }
                var opacity = if (r < 1) 1.0 else maxOf(color.x, color.y, color.z).sat()
                if (rings != null) {
                    val p = Ray(x, y, -(axis.x * x + axis.y * y) / axis.z)
                    if (p.z > face) {
                        val band = belt(p.length())
                        val coverage = (band ushr 24) / 255.0
                        if (coverage > 0.0) {
                            val shadow = (p + key * max(0.0, -p.dot(key))).length()
                            val material = Ray(
                                .188 + (band shr 16 and 255) * .0064,
                                .159 + (band shr 8 and 255) * .0061,
                                .118 + (band and 255) * .0055
                            )
                            color = color.mix(material * (.11 + .92 * smooth(.94, 1.06, shadow)), coverage)
                            opacity += (1 - opacity) * coverage
                        }
                    }
                }
                red += color.x.sat()
                green += color.y.sat()
                blue += color.z.sat()
                alpha += opacity
            }
            val coverage = (alpha * 255 / (samples * samples)).roundToInt()
            if (coverage == 0) continue
            fun channel(c: Double) = ((c / alpha).sat() * 255).roundToInt()
            image.setRGB(i, j, (coverage shl 24) or (channel(red) shl 16) or (channel(green) shl 8) or channel(blue))
        }
        ImageIO.write(image, "png", File(out, "$name.png"))
    }
}

internal fun bakePreviews(maps: File, out: File) {
    out.mkdirs()
    Disc("saturn", .25, Ray(-.702, -.697, .129), Ray(.32, .22, .11), .335, .356, .16).bake(maps, out)
    Disc("mars", .346, Ray(.72, .62, .29), Ray(.81, .31, .14), -.42, .269, -.93).bake(maps, out)
    Disc("earth", .353, Ray(-.81, .41, .5), Ray(.24, .61, 1.23), -.254, .32, .525).bake(maps, out)
    Disc("moon", .332, Ray(.88, .25, .26), Ray(0.0, 0.0, 0.0), .29, 0.0, .04).bake(maps, out)
    Disc("sun", .311, Ray(-.80, .52, .19), Ray(1.0, .47, .11), 0.0, 0.0, 0.0).bake(maps, out)
}
