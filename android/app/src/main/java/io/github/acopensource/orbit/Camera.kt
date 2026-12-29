package io.github.acopensource.orbit

import kotlin.math.*

internal class Camera {
    var eye = V.ZERO
    var right = V(1f,0f,0f)
    var up = V.UP
    var forward = V(0f,0f,-1f)
    var destination = V.ZERO
    var arrival = V.ZERO
    var previousTarget = V.ZERO
    var earthrise=V.ZERO
    var cx = 0f
    var cy = 0f
    var focal = 0f
    var span = 0f
    var width = 0f
    var height = 0f
    var bank = 0f
    private val orbitPath=ReaderOrbit()
    fun axes(f: V, vertical: V) {
        forward = f.normalized()
        val r = forward.cross(vertical).normalized()
        val u = r.cross(forward)
        right = r*cos(bank) + u*sin(bank)
        up = right.cross(forward)
    }

    fun view(q: V): V {
        val delta = q-eye
        return V(delta.dot(right),delta.dot(up),delta.dot(forward))
    }

    var system:OrbitalField?=null
        private set

    fun position(p: Pose, port: Port, w: Float, h: Float) {
        width = w
        height = h
        span = min(w,h)
        val d = smooth(0f,1f,p.descent)
        val approachShot=smooth(.35f,.98f,p.descent)
        if(d>0f) orbitPath.follow(p)
        val j=p.jump
        val b=p.direction.toFloat()
        val distant=smooth(.52f,1f,p.intro)
        val start=smooth(.02f,.54f,p.intro)*(1f-distant)
        val flight=smooth(0f,.34f,j)*smooth(1f,.60f,j)
        val blend=smooth(.2f,.82f,j)
        fun scale(w:World)=when(w) {
            World.Work -> .968f
            World.Logs -> 1.084f
            World.About -> 1.38f
            World.Resume -> .905f
            World.Contact -> 1.088f
        }
        fun offset(w:World)=when(w) {
            World.Work -> .041f
            World.Logs -> -.089f
            World.About -> .142f
            World.Resume -> -.063f
            World.Contact -> -.096f
        }
        val framing=mix(scale(p.from),scale(p.to),blend)
        val xShift=mix(offset(p.from),offset(p.to),blend)
        fun lift(w:World)=when(w) { World.Work -> .084f; World.About -> .042f; else -> 0f }
        val upShift=mix(lift(p.from),lift(p.to),blend)
        val still=(1f-flight)*(1f-d)
        val move=still*(1f-start)*(1f-distant)
        val t=p.seconds
        val zoom=p.inspection
        val breathe=sin(.23f*t)*.025f
        cx=mix(port.x*w,w*.5f,d+flight)+span*still*(xShift*(1f+zoom)+.012f*sin(.27f*t)+start*.39f)
        cx+=(orbitPath.offset*span-.247f*w*smooth(1.21f,1.61f,w/h))*approachShot
        cy=mix(port.y*h,orbitPath.horizon*h,d)
        cy=mix(cy,h*.5f,flight)
        cy+=still*span*(.014f*sin(.36f*t)+start*.16f+(framing-1f)*.134f-upShift)
        cx=mix(cx,w*.5f,distant)
        cy=mix(cy,h*.5f,distant)
        val distance=3.72f
        val rest=port.radius*span*sqrt(distance*distance-1f)
        focal=mix(rest*(1f+(framing-1f)*still),span*mix(.96f,orbitPath.lens,approachShot),d)*(1f-.315f*p.speed*(1f-.86f*smooth(.06f,.62f,p.intro)))
        destination=V(5.45f*b,1.73f*b,-23.5f)
        val orbitOffset=.09f*sin(t*.097f)
        earthrise=V(1.98f+orbitOffset,2.09f-orbitOffset,-2.01f)
        val turn=when(p.world) {
            World.Work -> -.83f
            World.Logs -> .98f
            World.About -> .245f
            World.Resume -> 2.025f
            World.Contact -> -.72f
        }
        val chapter=max(1f,p.passage)
        val arc=abs(sin(PI.toFloat()*chapter))*d
        val eclipse=if(p.from==World.Contact) smooth(0f,.695f,zoom) else 0f
        val orbit=p.tiltX*.61f+.058f*sin(t*.124f)
        val limb=-.343f+min(0f,p.tiltX)*.37f+max(0f,p.tiltX)*.036f+.009f*sin(t*.17f)
        val az=mix(turn*d+.36f*sign(turn)*sin(PI.toFloat()*d),orbitPath.longitude,approachShot) +
            mix(orbit,limb,eclipse)*move - start*.35f
        val latitude=when(p.world) {
            World.Work -> -.593f
            World.Logs -> .068f
            World.About -> .253f
            World.Resume -> -1.035f
            World.Contact -> .551f
        }
        val el=mix(latitude*d,orbitPath.latitude,approachShot)+(p.tiltY*.59f+breathe+.081f*eclipse)*move+start*.145f
        val dir=V(sin(az)*cos(el),sin(el),cos(az)*cos(el))
        val north=V(-sin(az)*sin(el),cos(el),-cos(az)*sin(el))
        val initialRadius=rest*framing/(port.launch*span)
        val base=if(p.world==World.Contact) 2.65f else 1.17f
        val approach=mix(mix(distance,base,smooth(.015f,.82f,p.descent)),orbitPath.range,
            smooth(.648f,1f,p.descent))-1.57f*zoom*move
        val radius=mix(approach,sqrt(1f+initialRadius*initialRadius),distant)-1.79f*start*still
        eye=dir*radius
        val pitch=asin(1f/radius)*smooth(.07f,.95f,d)*(if(p.world==World.Contact) 1f-approachShot else 1f)-arc*.041f
        val head=dir*(-cos(pitch))+north*sin(pitch)
        val landingRoll=(if(p.world.ordinal%2==0) 1f else -1f)
        bank=(.24f*sin(PI.toFloat()*d)+.18f*arc)*landingRoll+orbitPath.slope*approachShot-.45f*start*still+
            (p.tiltX*.16f+sin(.142f*t)*.031f)*move
        if(p.from.lunarTransfer(p.to)) {
            val outbound=p.from==World.Resume
            val u=if(outbound) j else 1f-j
            val earth=earthrise*4f-eye*3f
            destination=earth*(if(outbound) 1f else -1f)
            val distance=.28f*smooth(0f,.42f,u)+.47f*smooth(.245f,.77f,u)+.25f*smooth(.6f,1f,u)
            val rise=smooth(0f,.17f,u)*smooth(.49f,.21f,u)
            val turn=smooth(.38f,.72f,u)*smooth(1f,.72f,u)
            val skim=smooth(.62f,.855f,u)*smooth(1f,.855f,u)
            val deviation=V(-.72f*rise+1.68f*turn,.19f*rise-.65f*turn,-2.87f*skim)
            val local=eye+earth*distance+deviation
            eye=if(outbound) local else local-earth
            bank+=-.32f*rise+.29f*turn
            val aim=smooth(.078f,.4f,u)*smooth(1f,.63f,u)
            axes(head*(1f-aim)+(earth-local).normalized()*aim,north)
        } else if(p.from!=p.to) {
            val travel=.188f*smooth(0f,.34f,j)+.642f*smooth(.21f,.72f,j)+.17f*smooth(.53f,1f,j)
            val depart=smooth(0f,.266f,j)*smooth(.69f,.31f,j)
            val brake=smooth(.43f,.66f,j)*smooth(1f,.66f,j)
            val deviation=V(b*(1.09f*depart-1.59f*brake),.52f*depart+.81f*brake,0f)
            eye=destination*travel+eye+deviation
            bank+=b*(.395f*depart-.315f*brake+.095f*flight)
            val gaze=head+V(b*(.235f*flight-.266f*depart+.187f*brake),-.083f*sin(j*6.283f)-.06f*brake,0f)
            val entry=smooth(.54f,.772f,j)*smooth(1f,.772f,j)
            if(entry==0f) axes(gaze,north)
            else {
                val run=(j-.772f)*b
                val pass=when(p.to) {
                    World.Work -> if(b>0f) V(-1.2f+6.4f*run,1.16f,1.89f) else V(.88f+4.3f*run,-.27f,2.30f)
                    World.Logs -> V(-1.34f*b+6.8f*run,.47f,2.31f)
                    World.About -> V(.48f-.76f*b+3.4f*run,-1.15f-.32f*b,2.45f)
                    World.Resume -> V(-.85f*b+5.3f*run,1.46f,1.79f)
                    World.Contact -> V(-1.7f*b+4.8f*run,.28f,3.06f)
                }
                val pan=when(p.to) {
                    World.Work -> V(.065f*b,-.10f,.26f*b)
                    World.Logs -> V(.134f*b,.095f,-.23f*b)
                    World.About -> V(.075f,.128f,.35f)
                    World.Resume -> V(-.06f,-.21f,.445f*b)
                    World.Contact -> V(.105f*b,-.075f,-.105f*b)
                }
                val bias=gaze.normalized()-(destination-eye).normalized()
                eye+=(destination+pass-eye)*entry
                bank+=pan.z*entry
                val aim=(destination-eye).normalized()+bias*(1f-entry)
                axes(aim+V(pan.x,pan.y,0f)*entry,north)
            }
        } else axes(head,north)
        arrival=destination
        p.diversion?.let { turn ->
            val along=smooth(0f,1f,turn.phase)
            val swing=turn.side*sin(PI.toFloat()*along)
            bank+=swing*.21f
            axes(forward+right*(swing*.115f),north)
            val range=view(destination).z.coerceAtLeast(1f)
            val gap=(right+up*.144f)*(turn.side*(width*.82f*range/focal+4.3f))
            arrival=destination+gap*(1f-along)
            previousTarget=destination-gap*along
        }
        system=if(p.map>0f && port.field!=null) OrbitalField(port.field,p.phase,p.world) else null
        system?.move(this,p)
    }
}
