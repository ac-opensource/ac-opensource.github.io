package io.github.acopensource.orbit

import com.github.weisj.jsvg.parser.LoaderContext
import com.github.weisj.jsvg.parser.SVGLoader
import com.github.weisj.jsvg.parser.resources.ResourcePolicy
import com.github.weisj.jsvg.view.ViewBox
import java.awt.Font
import java.awt.GraphicsEnvironment
import java.awt.RenderingHints.*
import java.awt.image.BufferedImage
import java.io.File
import javax.imageio.ImageIO
import kotlin.math.roundToInt

fun main(args:Array<String>) {
    val sources=File(args[0])
    val fonts=File(args[1])
    val output=File(args[2])
    output.mkdirs()
    val environment=GraphicsEnvironment.getLocalGraphicsEnvironment()
    val families=mapOf("Manrope" to "manrope_medium.ttf","Space Grotesk" to "grotesk_medium.ttf").mapValues {
        val font=Font.createFont(Font.TRUETYPE_FONT,File(fonts,it.value))
        environment.registerFont(font)
        font.family
    }
    val context=LoaderContext.builder().externalResourcePolicy(ResourcePolicy.DENY_ALL).build()
    val loader=SVGLoader()
    val files=sources.listFiles().orEmpty().filter { it.extension=="svg" }
    val names=files.map { it.nameWithoutExtension+".png" }.toSet()
    output.listFiles().orEmpty().filter { it.extension=="png" && it.name !in names }.forEach { check(it.delete()) }
    for (file in files) {
        var source=file.readText()
        for((family,face) in families) {
            source=source.replace("font-family=\"$family\"","font-family=\"$face\"")
                .replace("font-family: '$family'","font-family: '$face'")
        }
        val svg=source.byteInputStream().use { requireNotNull(loader.load(it,file.toURI(),context)) { file.name } }
        val box=svg.viewBox()
        val width=2160
        val height=(width*box.height/box.width).roundToInt()
        require(height in 1..4096)
        val image=BufferedImage(width,height,BufferedImage.TYPE_INT_ARGB)
        val canvas=image.createGraphics()
        try {
            canvas.setRenderingHint(KEY_ANTIALIASING,VALUE_ANTIALIAS_ON)
            canvas.setRenderingHint(KEY_TEXT_ANTIALIASING,VALUE_TEXT_ANTIALIAS_ON)
            canvas.setRenderingHint(KEY_FRACTIONALMETRICS,VALUE_FRACTIONALMETRICS_ON)
            svg.render(null,canvas,ViewBox(width.toFloat(),height.toFloat()))
        } finally { canvas.dispose() }
        check(ImageIO.write(image,"png",File(output,file.nameWithoutExtension+".png")))
    }
}
