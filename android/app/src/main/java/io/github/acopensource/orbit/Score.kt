package io.github.acopensource.orbit

import java.nio.ShortBuffer
import kotlin.math.*

internal const val SAMPLE_RATE=24_000

internal class Score(private val bed:ShortBuffer,private val air:ShortBuffer,private val entry:ShortBuffer) {
    private class Voice(val bass:Float,val air:Float,val width:Float,val level:Float)
    private val voices=World.entries.map {
        when(it) {
            World.Work -> Voice(0f,0f,0f,1f)
            World.Logs -> Voice(.32f,-.46f,-.27f,.89f)
            World.About -> Voice(-.33f,.71f,.15f,.98f)
            World.Resume -> Voice(-.68f,-.17f,-.32f,.72f)
            World.Contact -> Voice(.23f,.58f,.04f,.94f)
        }
    }
    var latency=.07f
    private var bass=0f
    private var airGain=0f
    private var width=0f
    private var lowLeft=0f
    private var lowRight=0f
    private var midLeft=0f
    private var midRight=0f
    private var head=0
    private var master=0f
    private var level=0f
    private var thrust=0f
    private var tilt=0f
    private var phase=0f
    private var prior:Pose?=null
    private var lastCue=0
    private var touch=0f
    private var pulse=0f
    private val passes=Array(3) { Pass() }
    private var active=0
    private val sine=FloatArray(2048) { sin(2*PI*it/2048).toFloat() }

    private class Pass {
        lateinit var clip:ShortBuffer
        var head=0f
        var rate=1f
        var gain=0f
        var amplitude=0f
        var direction=0f
    }

    private fun play(rate:Float,gain:Float,delay:Float,direction:Int,clip:ShortBuffer=air) {
        val pass=passes[active]
        active=(active+1)%passes.size
        pass.clip=clip
        val peak=if(clip===entry) .397f else .847f
        pass.head=(peak-(delay-latency)*rate)*SAMPLE_RATE
        pass.rate=rate
        pass.amplitude=0f
        pass.gain=gain
        pass.direction=direction.toFloat()
    }

    private fun sequence(p:Pose,scrub:Boolean) {
        val before=prior
        if(before===p) return
        val pace=p.pace
        if(before==null) {
            if(p.intro>.42f) play(.68f,.29f,p.intro*.95f,-1)
        } else {
            val jump=p.jump-before.jump
            val dive=p.landing-before.landing
            val reverse=dive*lastDive<0f && before.landing>0f && before.landing<1f
            if(scrub || jump<0f && p.jump>0f || reverse) passes.forEach { it.gain=0f }
            if(p.jump>0f && jump>0f && !scrub && (before.jump==0f || dragging || lastJump<0f)) {
                val rate=(.79f+.036f*p.to.ordinal)*sqrt(pace)
                play(rate,if(p.interior) .41f else .49f,(.47f-p.jump).coerceAtLeast(.08f)*1.53f/pace,p.direction)
            }
            if(scrub) lastDive=0f
            if(dive!=0f && !scrub) {
                if(dive>0f && (before.landing==0f || lastDive<0f || dragging && !p.interior))
                    play((.82f+.084f*p.world.ordinal)*sqrt(pace),.72f,(.67f-p.landing).coerceAtLeast(.06f)*1.46f/pace,0,entry)
                if(dive<0f && !p.interior && (before.landing==1f || lastDive>0f || dragging && before.landing>.32f))
                    play(.65f,.189f,.36f,-1)
                if(before.landing<.79f && p.landing>=.79f) pulse=1f
                lastDive=dive
            }
            if(jump!=0f) lastJump=jump
        }
        dragging=scrub
        prior=p
    }
    private var lastJump=0f
    private var lastDive=0f
    private var dragging=false

    fun render(out:ShortArray,p:Pose?,scrub:Boolean,tick:Int,volume:Float) {
        if(p!=null) sequence(p,scrub)
        if(tick!=lastCue) { lastCue=tick; touch=1f }
        val landing=p?.descent ?: 0f
        val detail=if(p==null) 0f else max(p.inspection,p.gaze.z*.78f)
        val speed=(p?.speed ?: 0f)*(if(scrub) .41f else 1f)
        val yaw=if(p==null) 0f else (p.direction*(.5f-p.jump)*speed-.3f*p.tiltX)
        val here=voices[p?.from?.ordinal ?: 0]
        val there=voices[p?.to?.ordinal ?: 0]
        val change=smooth(.22f,.78f,p?.jump ?: 0f)
        val glide=if(p!=null && (p.interior || p.homeEdge!=null) && p.settled && !scrub) p.glide else 0f
        val low=mix(here.bass,there.bass,change)+.04f*glide
        val top=mix(here.air,there.air,change)+.27f*detail-.18f*glide
        val space=mix(here.width,there.width,change)+.14f*detail+.11f*abs(glide)
        val scoreLevel=(.51f-.31f*landing+.12f*detail-.046f*speed-.005f*abs(glide))*mix(here.level,there.level,change)
        val speedLevel=speed*.074f+detail*.013f
        for(i in out.indices step 2) {
            master=mix(master,volume,if(volume<master) .007f else .00018f)
            level=mix(level,scoreLevel,.00034f)
            tilt=mix(tilt,yaw,.0019f)
            thrust=mix(thrust,speedLevel,.00058f)
            phase+=(55f+speed*18.42f+pulse*23f)*2048f/SAMPLE_RATE
            if(phase>=2048f) phase-=2048f
            val theta=phase.toInt()
            val body=(sine[theta]+.39f*sine[theta*2 and 2047]+.178f*sine[theta*3 and 2047])
            val engine=(thrust+.096f*pulse*(1f-pulse))*body
            val latch=touch*(1f-touch)*(.19f*sine[(theta*8) and 2047]+.04f*sine[(theta*19) and 2047])
            pulse*=.99936f
            touch*=.995f
            bass=mix(bass,low,.00042f)
            airGain=mix(airGain,top,.00042f)
            width=mix(width,space,.00042f)
            val dryLeft=bed[head].toFloat()
            val dryRight=bed[head+1].toFloat()
            lowLeft=mix(lowLeft,dryLeft,.035f)
            lowRight=mix(lowRight,dryRight,.035f)
            midLeft=mix(midLeft,dryLeft,.132f)
            midRight=mix(midRight,dryRight,.132f)
            val a=dryLeft+lowLeft*bass+(dryLeft-midLeft)*airGain
            val b=dryRight+lowRight*bass+(dryRight-midRight)*airGain
            val side=(a-b)*.5f*width
            var l=(a+side)*level+32767f*(engine*(1f-tilt)+latch)
            var r=(b-side)*level+32767f*(engine*(1f+tilt)+latch)
            head+=2
            if(head>=bed.limit()) head=0
            for(pass in passes) {
                if(pass.gain==0f && pass.amplitude<.00001f) continue
                pass.amplitude=mix(pass.amplitude,pass.gain,.0026f)
                val index=pass.head.toInt()
                val effect=pass.clip
                if(index>=effect.limit()/2-1) {
                    pass.gain=0f
                    pass.amplitude=0f
                    continue
                }
                if(index>=0) {
                    val f=(pass.head-index).coerceAtLeast(0f)
                    val k=index*2
                    val balance=pass.direction*((.85f-pass.head/SAMPLE_RATE)*1.42f).coerceIn(-.57f,.57f)
                    l+=mix(effect[k].toFloat(),effect[k+2].toFloat(),f)*pass.amplitude*(1f-balance)
                    r+=mix(effect[k+1].toFloat(),effect[k+3].toFloat(),f)*pass.amplitude*(1f+balance)
                }
                pass.head+=pass.rate
            }
            val gain=master*1.64f
            out[i]=(l*gain).toInt().coerceIn(-32767,32767).toShort()
            out[i+1]=(r*gain).toInt().coerceIn(-32767,32767).toShort()
        }
    }
}
