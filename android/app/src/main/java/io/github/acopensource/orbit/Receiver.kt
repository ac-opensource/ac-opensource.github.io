package io.github.acopensource.orbit

import kotlin.math.*

internal class Receiver {
    @Volatile var tuning=-1f
    private val pcm=ShortArray(32768)
    private var written=0L
    @Volatile private var end=0L
    private var wet=0f
    private var cursor=.5f
    private var frequency=.042f
    private var band=0f
    private var low=0f

    fun reset() {
        end=0
        written=0
        wet=0f
        low=0f
        band=0f
        tuning=-1f
    }

    fun process(stereo:ShortArray,buffered:Int) {
        val dial=tuning
        val target=if(dial<0f) 0f else 1f
        if(target>0f || wet>.0001f) {
            val center=if(target>0f) dial.unit() else cursor
            val coefficient=2f*sin(PI.toFloat()*65f*exp(1.83f*center)/SAMPLE_RATE)
            for(i in stereo.indices step 2) {
                val l=stereo[i].toFloat()
                val r=stereo[i+1].toFloat()
                cursor=mix(cursor,center,.0019f)
                frequency=mix(frequency,coefficient,.0019f)
                wet=mix(wet,target,if(target>0f) .00162f else .0005f)
                low+=frequency*band
                band+=frequency*((l+r)*.5f-low-.265f*band)
                val pan=.62f*(cursor-.5f)
                val selected=band*.372f
                stereo[i]=mix(l,l*.64f+selected*(1f-pan),wet).toInt().coerceIn(-32767,32767).toShort()
                stereo[i+1]=mix(r,r*.64f+selected*(1f+pan),wet).toInt().coerceIn(-32767,32767).toShort()
            }
        } else if(wet!=0f) {
            wet=0f
            low=0f
            band=0f
        }
        val origin=(written*2).toInt() and (pcm.size-1)
        val first=min(stereo.size,pcm.size-origin)
        stereo.copyInto(pcm,origin,0,first)
        if(first<stereo.size) stereo.copyInto(pcm,0,first)
        written+=stereo.size/2
        end=written-buffered.coerceIn(0,8192)
    }

    fun read(left:FloatArray,right:FloatArray,weight:Float):Boolean {
        val last=end
        val count=left.lastIndex
        val active=last>=2400L
        val phase=(last*110/SAMPLE_RATE)*SAMPLE_RATE/110
        val start=phase.toInt()-1632
        val mask=pcm.size-1
        for(i in 0..count) {
            val index=(start+i*1620/count)*2 and mask
            val l=if(active) pcm[index].toFloat() else 0f
            val r=if(active) pcm[index+1].toFloat() else 0f
            left[i]=mix(left[i],l,weight)
            right[i]=mix(right[i],r,weight)
        }
        return active
    }
}
