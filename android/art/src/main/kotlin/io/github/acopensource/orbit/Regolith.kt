package io.github.acopensource.orbit

import kotlin.math.*
import kotlin.random.Random

internal object Regolith {
    private const val size=512
    private const val mask=size-1
    private fun index(x:Int,y:Int)=(x and mask)+(y and mask)*size

    fun tile():ByteArray {
        val seed=Random(613342)
        val soil=FloatArray(size*size)
        val rays=FloatArray(size*size)
        for(scale in intArrayOf(64,32,16,8,4,2,1)) {
            val wave=FloatArray(size*size) { seed.nextFloat()-.5f }
            for(y in 0 until size) {
                val j=y/scale*scale
                val v=smooth(0f,scale.toFloat(),(y-j).toFloat())
                for(x in 0 until size) {
                    val i=x/scale*scale
                    val u=smooth(0f,scale.toFloat(),(x-i).toFloat())
                    val a=mix(wave[index(i,j)],wave[index(i+scale,j)],u)
                    val b=mix(wave[index(i,j+scale)],wave[index(i+scale,j+scale)],u)
                    soil[index(x,y)]+=mix(a,b,v)*scale.pow(.62f)*.128f
                }
            }
        }
        val old=soil.copyOf()
        repeat(3200) {
            val radius=(1.75f+min(59f,.79f/sqrt(.00005f+seed.nextFloat())))*(.8f+.45f*seed.nextFloat())
            val x=seed.nextInt(size)
            val y=seed.nextInt(size)
            val age=.27f+.72f*seed.nextFloat()
            val phase=seed.nextFloat()*6.283f
            val depth=radius*age
            val bound=ceil(radius*1.92f).toInt()
            for(j in -bound..bound) for(i in -bound..bound) {
                val z=index(x+i,y+j)
                val path=sqrt((i*i+j*j).toFloat())/radius
                if(path>1.9f) continue
                val azimuth=atan2(j.toFloat(),i.toFloat())
                val d=path*(1f+.03f*sin(5f*azimuth+phase)+.021f*sin(8f*azimuth)+.021f*old[z])
                val rim=exp(-((d-.975f)*7.62f).pow(2f))
                val hollow=1f-smooth(.29f,.995f,d)
                val peak=.094f*smooth(7f,24f,radius)*(1f-smooth(.03f,.21f,d))
                val ray=sin(azimuth*19f+phase+old[z]*2.4f)*.44f+sin(azimuth*31f-phase)*.26f
                val fall=(1f-smooth(.96f,1.85f,d))*max(.05f,.37f+ray)
                val rock=.086f*rim-.239f*hollow+peak+.017f*fall
                soil[z]=mix(soil[z],old[z],age*hollow*.83f)+rock*depth
                rays[z]+=age*(.26f*rim+.107f*fall-.093f*hollow)
            }
        }
        fun encode(x:Float)=(x*255f).roundToInt().coerceIn(0,255).toByte()
        val data=ByteArray(soil.size*4)
        for(y in 0 until size) for(x in 0 until size) {
            val k=index(x,y)
            val dx=soil[index(x+1,y)]-soil[index(x-1,y)]
            val dy=soil[index(x,y+1)]-soil[index(x,y-1)]
            data[4*k]=encode(.5f+.394f*dx)
            data[4*k+1]=encode(.5f+.394f*dy)
            data[4*k+2]=encode(.5f+rays[k]+(soil[k]-old[k])*.037f+.035f*old[k])
            data[4*k+3]=encode(.5f+.58f*(old[k]-.5f*(old[index(x-3,y-4)]+old[index(x+3,y+4)])))
        }
        return data
    }

    private fun Int.pow(p:Float)=toFloat().pow(p)
}
