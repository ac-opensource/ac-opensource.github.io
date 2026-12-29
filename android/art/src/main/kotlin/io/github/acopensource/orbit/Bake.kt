package io.github.acopensource.orbit

import java.io.BufferedOutputStream
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.random.Random
import javax.imageio.ImageIO

fun main(args:Array<String>) {
    val file=File(args[0])
    file.parentFile.mkdirs()
    val maps=File(args[1])
    BufferedOutputStream(file.outputStream()).use { stream ->
        fun mesh(vertices:FloatArray, stride:Int=9) {
            require(vertices.isNotEmpty() && vertices.size%stride==0 && vertices.all(Float::isFinite))
            val data=ByteBuffer.allocate(4+vertices.size*4).order(ByteOrder.LITTLE_ENDIAN)
            data.putInt(vertices.size)
            data.asFloatBuffer().put(vertices)
            stream.write(data.array())
        }
        stream.write(Random(54193).nextBytes(64*64*64*4))
        val water=ImageIO.read(File(maps,"earth_specular_map.tif"))
        val night=ImageIO.read(File(maps,"earth_nightmap.jpg"))
        require(listOf(water,night).all{it.width==2048 && it.height==1024})
        for(y in 0 until 1024) for(x in 0 until 2048) {
            val mask=water.getRGB(x,y) and 255
            val light=night.getRGB(x,y) shr 16 and 255
            stream.write(255-mask)
            stream.write((light-14).coerceAtLeast(0))
        }
        val sky=ImageIO.read(File(maps,"stars_milky_way.jpg"))
        require(sky.width==8192 && sky.height==4096)
        val pixels=IntArray(8192*4)
        val luma=ByteArray(2048)
        for (y in 0 until 1024) {
            sky.getRGB(0,y*4,8192,4,pixels,0,8192)
            for(x in 0 until 2048) {
                var max=0
                var total=0
                for (j in 0 until 4) for(i in 0 until 4) {
                    val argb=pixels[j*8192+x*4+i]
                    val energy=((argb shr 16 and 255)+2*(argb shr 8 and 255)+(argb and 255))/4
                    max=maxOf(max,energy)
                    total+=energy
                }
                luma[x]=minOf(255,(total+3*max)/7).toByte()
            }
            stream.write(luma)
        }
        val band=ImageIO.read(File(maps,"saturn_ring_alpha.png"))
        require(band.width==2048)
        for(x in 0 until 2048) {
            val color=band.getRGB(x,band.height/2)
            stream.write(color shr 16)
            stream.write(color shr 8)
            stream.write(color)
            stream.write(color ushr 24)
        }
        val heights=ImageIO.read(File(maps,"ldem_4_uint.tif")).raster
        require(heights.width==1440 && heights.height==720 && heights.sampleModel.getSampleSize(0)==16)
        for(y in 0 until heights.height) for(x in 0 until heights.width) {
            val halfMeters=heights.getSample(x,y,0)
            stream.write(((halfMeters+80)/160).coerceIn(0,255))
        }
        stream.write(Regolith.tile())
        mesh(Stardust.stars())
        mesh(Stardust.rings())
        mesh(RelayMesh.vertices(),30)
        mesh(Scenery.rock(),30)
    }

    bakePreviews(maps,file.resolveSibling("worlds"))
    file.resolveSibling("planets.orbit").outputStream().buffered().use { stream ->
        fun atlas(rgb:String, detail:String) {
            val color=ImageIO.read(File(maps,"$rgb.jpg"))
            val mono=ImageIO.read(File(maps,"$detail.jpg"))
            for (layer in listOf(color,mono)) require(layer.width==2048 && layer.height==1024)
            val line=ByteArray(2048*4)
            val row=IntArray(2048)
            val extra=IntArray(2048)
            for(y in 0 until 1024) {
                color.getRGB(0,y,2048,1,row,0,2048)
                mono.getRGB(0,y,2048,1,extra,0,2048)
                for (x in row.indices) {
                    line[x*4]=(row[x] shr 16).toByte()
                    line[x*4+1]=(row[x] shr 8).toByte()
                    line[x*4+2]=row[x].toByte()
                    line[x*4+3]=(extra[x] shr 8).toByte()
                }
                stream.write(line)
            }
        }
        atlas("saturn","sun")
        atlas("mars","moon")
        atlas("earth_daymap","earth_clouds")
    }
}
