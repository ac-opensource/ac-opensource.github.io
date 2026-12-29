package io.github.acopensource.orbit

import kotlin.math.*

internal enum class World(val label:String, val title:String, val body:String, val tint:Int) {
    Work("Work","Selected work","Saturn",0xfff0ceb0.toInt()),
    Logs("Logs","Field notes","Mars",0xffffab87.toInt()),
    About("About","About me","Earth",0xff98d8ff.toInt()),
    Resume("Résumé","Career path","Moon",0xffc9ccff.toInt()),
    Contact("Contact","Get in touch","Sun",0xffffca86.toInt());
    fun neighbor(step:Int)=entries[(ordinal+step+entries.size)%entries.size]
    fun lunarTransfer(other:World)=this==Resume && other==About || this==About && other==Resume
}

internal data class Port(val x:Float=.5f,val y:Float=.414f,val radius:Float=.38f,val horizon:Float=.145f,
    val launch:Float=.112f,val collapsed:Float=.062f,val field:Field?=null)

internal data class Light(val first:V=V(.18f,.154f,1f),val second:V=V.ZERO,val third:V=V.ZERO,val fourth:V=V.ZERO) {
    fun subject():V {
        var weight=0f
        var vertical=0f
        fun include(v:V) {
            if(v.z==0f) return
            val importance=v.z*smooth(.092f,.384f,v.x)*smooth(.916f,.573f,v.x)*smooth(.022f,.077f,v.y)
            weight+=importance
            vertical+=(v.x-.45f)*importance
        }
        include(first)
        include(second)
        include(third)
        include(fourth)
        return V(vertical/max(1f,weight),weight.unit(),0f)
    }
}
internal data class Shift(val start:ReaderOrbit,val light:Light,val t:Float)

internal data class Rotation(val drag:Float=0f,val speed:Float=0f,val holding:Boolean=false,val focus:World?=null)

internal data class ScrollTrack(val fold:Float=0f,val fraction:Float=0f,val travel:Float=0f,val moving:Boolean=false,
    val light:Light=Light(),val gaze:V=V.ZERO,val zoom:Float=0f,val homeEdge:Float?=null,val rotation:Rotation=Rotation())

internal data class Journey(val world:World,val reading:Boolean=false,val direction:Int=0,val level:Int=0)
internal data class Diversion(val previous:World,val side:Int,val phase:Float=0f)
internal data class Pose(val from:World,val to:World,val jump:Float,val landing:Float,val intro:Float,
    val direction:Int,val tiltX:Float,val tiltY:Float,val seconds:Float,val inspection:Float,
    val passage:Float,val settled:Boolean,val interior:Boolean=false,val fold:Float=0f,val read:Float=0f,
    val diversion:Diversion?=null,val lettering:Float=1f,val travel:Float=0f,val glide:Float=0f,
    val light:Light=Light(),val shift:Shift?=null,val tune:Float=0f,val vista:V=V.ZERO,val gaze:V=V.ZERO,
    val overview:Float=0f,val homeEdge:Float?=null,val pace:Float=1f,
    val radial:Boolean=false,val phase:Float=0f,val focus:World?=null,val tracing:World?=null,val reveal:Float=1f) {
    val map get()=if(!radial || from!=to) 0f else
        smooth(0f,1f,reveal)*smooth(.86f,.34f,intro)*smooth(.597f,.0f,max(landing,overview))*smooth(.75f,.02f,inspection)
    val descent get()=(landing+(1f-landing)*overview)*(1f-smooth(.0f,.47f,inspection))
    val world get()=if(jump<.5f) from else to
    val speed get()=max(smooth(.065f,.35f,jump)*smooth(.945f,.50f,jump),
        max(.56f*smooth(.965f,.715f,intro)*smooth(.18f,.58f,intro),
            .54f*smooth(.07f,.41f,landing)*smooth(.94f,.47f,landing)))
    val title get()=lettering*smooth(.36f,.98f,reveal)*(1f-smooth(.025f,.23f,jump)*smooth(.997f,if(to==World.Work) .835f else .79f,jump))*(1f-smooth(.018f,.253f,intro))
    val overlay get()=if(interior) 0f else (1f-smooth(.012f,.281f,landing))*(1f-smooth(0f,.52f,inspection))
}

internal class CameraClock {
    private val history=FloatArray(4)
    private var size=0
    private var cursor=0
    fun reset() {
        size=0
        cursor=0
    }

    fun step(elapsed:Float):Float {
        history[cursor]=elapsed.coerceIn(0f,.05f)
        cursor=(cursor+1)%history.size
        if(size<history.size) size++
        var total=0f
        for(i in 0 until size) total+=history[i]
        return total/size
    }
}

internal class Flight(initial: Journey,animate:Boolean,opening:Boolean=true,bearing:Float=0f) {
    var target=initial
    var motion=animate
    var scrub=0f
    var preview:World?=null
    var approach=-1f
    var inspect=0f
    var tuner=-1f
    private val dial=Axis(-1f,1f)
    private val pan=Axis(-1f,1f)
    private val crane=Axis(-1f,1f)
    private val clear=Axis(0f,1f)
    var track=ScrollTrack()
    var tiltX=0f
    var tiltY=0f
    private var from=initial.world
    private var to=from
    private var jump=0f
    private var drift=1
    private var radial=!initial.reading && initial.world==World.Work
    private var focus:World?=null
    @Volatile var phase=bearing
        private set
    private var reveal=1f
    private var spin=0f
    private var turning:Rotation?=null
    private var fromSummary=false
    private var diversion:Diversion?=null
    private var onward=false
    private var lettering=1f
    private var intro=if(animate && opening && !initial.reading) 1f else 0f
    private var landing=if(initial.reading) 1f else 0f
    private class Axis(private val min:Float,private val max:Float) {
        var value=0f
            private set
        private var velocity=0f

        fun reset() {
            value=0f
            velocity=0f
        }

        fun follow(dt:Float,target:Float,rate:Float,release:Boolean) {
            if(value==target && velocity==0f) return
            if(release) velocity=velocity.coerceIn(-1.62f,1.62f)
            val offset=value-target
            val speed=velocity+rate*offset
            val decay=exp(-rate*dt)
            val next=target+(offset+speed*dt)*decay
            velocity=(velocity-rate*speed*dt)*decay
            value=next.coerceIn(min,max)
            if(value!=next) velocity=0f
            if(abs(value-target)<.0006f && abs(velocity)<.008f) {
                value=target
                velocity=0f
            }
        }
    }
    private val yaw=Axis(-1.25f,1.25f)
    private val pitch=Axis(-1f,1f)
    private val zoom=Axis(0f,1.09f)
    private val dive=Axis(0f,1f)
    private var looking=false
    private var seconds=0f
    private var fold=0f
    private var read=0f
    private var passage=initial.level.toFloat()
    private var interior=initial.reading
    private var travel=0f
    private var glide=0f
    private var light=track.light
    private var vista=V.ZERO
    private var point=V.ZERO
    private var previous:Pose?=null
    private var level=initial.level
    private var shift:Shift?=null

    private fun glide(dt:Float) {
        val delta=track.travel-travel
        val following=track.moving && abs(delta)<1.8f && (landing==1f || !target.reading) && approach<0f
        if(!following) {
            travel=track.travel
            glide=0f
        } else if(dt>0f) {
            val movement=delta*(1f-exp(-dt*13.6f))
            travel+=movement
            val velocity=(movement/(dt*2.7f)).coerceIn(-1f,1f)
            glide=mix(glide,velocity,1f-exp(-dt*10.4f))
            if(abs(delta)<.00012f) travel=track.travel
            if(abs(glide)<.001f && travel==track.travel) glide=0f
        }
        fold=mix(fold,track.fold,1f-exp(-dt*16f))
        read=mix(read,track.fraction,1f-exp(-dt*12f))
        if(light!=track.light) {
            light=track.light
            point=light.subject()
        }
        val distance=point-vista
        vista=if(distance.length<.00021f) point else vista+distance*(1f-exp(-dt*9f))
    }

    fun step(delta:Float):Pose {
        val dt=delta.coerceIn(0f,.05f)
        val final=if(target.reading) 1f else 0f
        val homeGoal=!target.reading && target.world==World.Work
        if(from==to) {
            if(homeGoal && landing==0f && from==World.Work) {
                if(track.homeEdge!=null) fromSummary=dive.value>.55f || track.travel>.34f
                if(!fromSummary) radial=true
                if(approach<0f && inspect==0f && zoom.value==0f && track.gaze.z==0f) focus=null
            }
            if(homeGoal && landing>0f && !fromSummary) radial=true
            if(target.reading && landing==1f) radial=approach>=0f && target.level==1 && !fromSummary
            if(!target.reading && !homeGoal) radial=false
            if(radial && target.reading && (landing==0f || focus!=null)) {
                if(fromSummary) radial=false
                else {
                    from=if(landing==0f) target.world else focus ?: from
                    to=from
                    focus=null
                    drift=target.direction.takeIf { it!=0 } ?: 1
                }
            }
        }
        reveal=when {
            !motion -> 1f
            homeGoal && from!=to -> 0f
            else -> min(1f,reveal+dt/.36f)
        }
        if(!target.reading) interior=false
        else if(landing==1f || from!=to) interior=true
        val pace=when {
            homeGoal && radial -> 1.32f
            interior -> 2.26f
            !target.reading && target.world==World.Work && from!=target.world -> 1.93f
            target.reading -> 1.22f
            else -> 1f
        }
        val travelTime=dt*pace
        val prior=previous
        val reframingReader=motion && prior!=null && landing==1f && target.reading && prior.world==target.world && from==to
        val reframing=!track.moving && abs(track.travel-travel)>.28f
        val changing=reframingReader && (level!=target.level || reframing && shift==null)
        shift=when {
            !reframingReader -> null
            changing -> Shift(ReaderOrbit().apply { follow(prior) },prior.light,0f)
            else -> shift?.let { val t=it.t+dt/.58f;if(t>=1f) null else it.copy(t=t) }
        }
        level=target.level
        if(!motion) {
            intro=0f
            radial=homeGoal
            focus=null
            turning=null
            spin=0f
            from=target.world
            to=from
            jump=0f
            diversion=null
            onward=false
            lettering=1f
            landing=final
            fold=0f
            read=0f
            travel=0f
            glide=0f
            light=Light(V.ZERO)
            point=V.ZERO
            vista=V.ZERO
            passage=target.level.toFloat()
            yaw.reset()
            pitch.reset()
            zoom.reset()
            dive.reset()
            dial.reset()
            pan.reset()
            crane.reset()
            clear.reset()
            looking=false
        } else {
            seconds+=dt
            if(radial && homeGoal && from==to) {
                val rotation=track.rotation
                if(approach>=0f && preview!=null && landing==0f) focus=preview
                else if(track.gaze.z>0f && rotation.focus!=null) focus=rotation.focus
                if(rotation.holding) {
                    phase+=rotation.drag-(turning?.drag ?: 0f)
                    turning=rotation
                    spin=0f
                } else {
                    turning?.let {
                        phase+=rotation.drag-it.drag
                        spin=rotation.speed
                        turning=null
                    }
                    spin*=exp(-dt*3.9f)
                    if(approach<0f && landing==0f && inspect==0f && track.gaze.z==0f)
                        phase+=dt*(.038f+spin)
                }
            } else {
                turning=null
                spin=0f
            }
            diversion=diversion?.let {
                val progress=it.phase+travelTime/.39f
                if(progress>=1f) null else it.copy(phase=progress)
            }
            val same=target.world==from && from==to
            val guided=same && approach>=0f
            val idle=same && !target.reading && !guided
            val inspecting=same && !guided && (inspect>0f || idle && track.gaze.z>0f)
            val release=!inspecting && looking
            val rate=if(inspecting) 24f else if(idle && scrub==0f) 7.25f else 16f
            yaw.follow(dt,if(inspecting) tiltX else 0f,rate,release)
            pitch.follow(dt,if(inspecting) tiltY else 0f,rate,release)
            zoom.follow(dt,if(inspecting) inspect else 0f,if(inspecting) 14f else rate,release)
            looking=inspecting
            val free=same && approach<0f && track.gaze.z>0f
            val gaze=if(free) track.gaze else V.ZERO
            pan.follow(dt,gaze.x,if(free) 15f else 9f,!free)
            crane.follow(dt,gaze.y,if(free) 15f else 9f,!free)
            clear.follow(dt,gaze.z,if(free) 17f else 12f,false)
            val tuning=target.reading && target.world==World.Contact && tuner>=0f
            dial.follow(dt,if(tuning) 2f*tuner-1f else 0f,if(tuning) 19f else 6.8f,false)
            if(same) glide(dt)
            else {
                glide*=exp(-dt*12f)
                if(landing==0f) {
                    fold=0f
                    read=0f
                    vista=V.ZERO
                    travel=0f
                    glide=0f
                }
            }
            val home=target.world==World.Work && !target.reading && same
            val extent=if(home) smooth(.002f,.675f,travel) else 0f
            dive.follow(dt,extent,if(home && track.moving) 24f else 9f,false)
            passage=mix(passage,target.level.toFloat(),1f-exp(-dt*6.8f))
            if(abs(passage-target.level)<.001f) passage=target.level.toFloat()
            intro=(intro-dt/if(idle && scrub==0f && inspect==0f) 1.59f else .41f).coerceAtLeast(0f)
            if(guided) {
                val reverse=homeGoal && preview!=null && focus!=null && preview!=focus
                val end=when {
                    target.reading -> approach.coerceIn(.31f,1f)
                    reverse -> 0f
                    else -> approach.coerceIn(0f,.665f)
                }
                val distance=(end-landing)*(1f-exp(-dt*20f))
                landing+=distance.coerceIn(-1.95f*dt,1.95f*dt)
                if(abs(landing-end)<.0002f || reverse && landing<.018f) landing=end
            } else if(landing>0f && (!same || !target.reading)) {
                landing=(landing-travelTime/1.03f).coerceAtLeast(0f)
            } else if(scrub!=0f && target.world==from && !target.reading && landing==0f) {
                val sign=scrub.sign.toInt()
                if(from!=to && (drift!=sign || to!=from.neighbor(sign))) {
                    jump=(jump-dt*1.8f).coerceAtLeast(0f)
                    if(jump==0f) to=from
                } else {
                    drift=sign
                    to=from.neighbor(sign)
                    jump=mix(jump,abs(scrub).coerceAtMost(.395f),1f-exp(-dt*19f))
                }
            } else if(from!=to) {
                val change=target.world!=from && target.world!=to
                val turn=change && jump>.008f && from.lunarTransfer(to)!=from.lunarTransfer(target.world)
                if(change && !turn && jump<.53f && diversion==null) {
                    val side=target.direction.takeIf { it!=0 } ?: (target.world.ordinal-to.ordinal).sign
                    if(jump>.012f) diversion=Diversion(to,side)
                    else drift=side
                    to=target.world
                }
                if(target.world==from || turn && jump<.48f) {
                    jump=(jump-dt/if(turn) .73f else 1.10f).coerceAtLeast(0f)
                    if(jump==0f) to=from
                } else {
                    jump+=travelTime/1.53f
                    if(jump>=1f) {
                        from=to
                        jump=0f
                    }
                }
            } else if(!same) {
                to=target.world
                drift=target.direction.takeIf { it!=0 } ?: (to.ordinal-from.ordinal).sign
            } else if(target.reading) landing=(landing+travelTime/1.46f).coerceAtMost(1f)
            if(radial && from==to && landing==0f && homeGoal && from!=target.world) {
                from=target.world
                to=from
            }
            if(from==to) diversion=null
            if(radial || target.world==from || target.world==to && jump>=.24f) onward=false
            else if(target.world!=to && (jump>.46f || from==to)) onward=true
            lettering=(lettering+dt*if(onward) -8f else 6f).unit()
        }
        val settled=from==to && from==target.world && landing==final && intro==0f && zoom.value==0f && reveal==1f
        val result=Pose(from,to,jump,landing,intro,drift,yaw.value,pitch.value,seconds,zoom.value,passage,
            settled,interior,fold,read,diversion,lettering,travel,glide,light,shift,dial.value,vista,
            if(clear.value==0f) V.ZERO else V(pan.value,crane.value,clear.value),dive.value,track.homeEdge,pace,radial,phase,focus,
            if(radial && target.reading) from else track.rotation.focus,reveal)
        previous=result
        return result
    }
}
