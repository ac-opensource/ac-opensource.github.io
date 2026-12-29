package io.github.acopensource.orbit

import kotlin.math.*

internal data class Field(val width:Float,val height:Float,val left:Float,val top:Float,
    val right:Float,val bottom:Float,val density:Float,val wide:Boolean) {
    val span=min(right-left,bottom-top).coerceAtLeast(1f)
    val caption=(span*.034f).coerceIn(11f*density,15f*density)
    val padded=caption*1.79f
    val focal=span*1.53f
    val tracks:List<Trajectory>
    val scale:Float
    val cx:Float
    val cy:Float

    init {
        val w=min(right-left,span*1.42f)
        val h=min(bottom-top-padded,span*1.18f)
        val unit=(1.22f-6.9f*caption/span).coerceIn(.7f,1f)*span/focal
        fun path(world:World,angle:Float,rx:Float,ry:Float,tilt:Float,e:Float,size:Float):Trajectory {
            val u=V(w*rx*cos(tilt)/focal,-w*rx*sin(tilt)/focal,.023f*sin(angle))
            val v=V(-h*ry*sin(tilt)/focal,-h*ry*cos(tilt)/focal,.24f*rx)
            return Trajectory(world,u,v,angle,e,size*unit,V(0f,0f,-1f)-u*e)
        }
        val tight=smooth(.046f,.079f,caption/span)
        val distance=4.65f
        tracks=listOf(
            path(World.Work,-.58f,.515f,.528f,-.241f,.052f,.057f),
            path(World.Logs,2.55f,.464f,.47f,.068f,.092f,.031f),
            path(World.About,.95f,.419f,.435f,-.125f,.017f,.046f),
            path(World.Resume,-2.45f,.379f+.038f*tight,.38f+.096f*tight,.133f,.055f,.025f),
            Trajectory(World.Contact,V.ZERO,V.ZERO,0f,0f,.095f*distance*unit,V(0f,0f,-distance))
        )
        fun limit(x:Float,y:Float,edge:Boolean=true)=tracks.maxOf { it.extent(x,y,edge) }*focal
        val l=limit(-1f,0f)
        val r=limit(1f,0f)
        val t=limit(0f,1f)
        val b=limit(0f,-1f)
        val wl=limit(-1f,0f,false)
        val wr=limit(1f,0f,false)
        val label=caption*2.07f
        val pad=max(density*8f,span*.031f)
        val usable=right-left-pad*2
        val horizontal=minOf(usable/(l+r),(usable-label*2)/(wl+wr),(usable-label)/(l+wr),(usable-label)/(wl+r))
        scale=min(horizontal,(bottom-top-padded-pad*2)/(t+b)).coerceIn(.08f,1.12f)
        cx=(left+right+max(l*scale,wl*scale+label)-max(r*scale,wr*scale+label))*.5f
        cy=(top+bottom-padded+(t-b)*scale)*.5f
    }
}

internal class Trajectory(val world:World,val axis:V,val minor:V,private val start:Float,private val eccentricity:Float,
    val size:Float,val origin:V) {
    fun at(phase:Float):Orbit {
        if(world==World.Contact) return Orbit(this,0f,origin)
        val mean=start+phase
        var a=mean
        repeat(3) { a=mean+eccentricity*sin(a) }
        return Orbit(this,a,origin+axis*cos(a)+minor*sin(a))
    }

    private fun rim(x:Float,y:Float,z:Float):Float {
        val sphere=sqrt(1f+z*z)
        if(world!=World.Work) return sphere*size
        val ring=2.015f*hypot(.9444f*x+.329f*y,.1147f*x-.3294f*y+.9374f*z)
        return max(sphere,ring)*size
    }

    fun extent(x:Float,y:Float,edge:Boolean):Float {
        var slope=0f
        repeat(7) {
            val normal=V(x,y,slope)
            val reach=hypot(axis.dot(normal),minor.dot(normal))
            val radius=if(edge) rim(x,y,slope) else 0f
            slope=(origin.x*x+origin.y*y+reach+radius)/-origin.z
        }
        return slope
    }

    fun lower(point:V):Float {
        var slope=-point.y/-point.z
        repeat(4) { slope=(rim(0f,-1f,slope)-point.y)/-point.z }
        return rim(0f,-1f,slope)
    }
}

internal class Orbit(val path:Trajectory,val phase:Float,val point:V) {
    val world get()=path.world
    val size get()=path.size
}
internal class Marker(val world:World,val x:Float,val y:Float,val radius:Float,val caption:Float)
internal class MapFrame(val field:Field,val markers:List<Marker>,val alpha:Float) {
    fun near(prior:MapFrame):Boolean {
        if(alpha!=1f || prior.alpha!=1f || field!=prior.field) return false
        val limit=(field.density*.42f).coerceAtMost(1f)
        for(i in markers.indices) {
            val a=markers[i]
            val b=prior.markers[i]
            if(abs(a.x-b.x)>=limit || abs(a.caption-b.caption)>=limit || abs(a.y-b.y)>=limit ||
                abs(a.radius-b.radius)>=limit) return false
        }
        return true
    }
}

internal class OrbitalField(val field:Field,phase:Float,val focus:World) {
    val paths=field.tracks.map { it.at(phase) }
    val anchor get()=paths[focus.ordinal]

    fun center(orbit:Orbit)=(orbit.point-anchor.point)*(1f/anchor.size)
    fun ratio(orbit:Orbit)=orbit.size/anchor.size

    fun move(c:Camera,p:Pose) {
        val map=p.map
        val toward=1f-map
        val start=anchor.point*(-1f/anchor.size)
        val arc=map*toward*4f
        val side=if(anchor.point.x>0f) 1f else -1f
        val yaw=p.tiltX*.16f*map
        val pitch=p.tiltY*.14f*map
        val orbit=V(yaw,pitch,0f)*start.length
        val view=(start+orbit).normalized()
        val arcAway=V(-anchor.point.x,-anchor.point.y,0f)*(.98f*arc)
        val dir=(view*map+c.eye.normalized()*toward+arcAway).normalized()
        val distance=exp(mix(ln(c.eye.length),ln(start.length),map))
        c.eye=dir*distance
        val seek=smooth(0f,.48f,toward)*smooth(1f,.5f,toward)*.82f
        val heading=V(-yaw,-pitch,-1f)*map+c.forward*toward-arcAway
        val look=(heading*(1f-seek)-dir*seek).normalized()
        val turn=(c.bank*toward+arc*side*.143f+p.tiltX*map*.09f)
        val vertical=c.up*cos(c.bank)+c.right*sin(c.bank)
        c.bank=turn
        c.axes(look,V.UP*map+vertical*toward)
        val sx=c.width/field.width
        val sy=c.height/field.height
        val shift=if(field.wide) 0f else p.homeEdge?.let { max(0f,field.bottom-it*field.height) } ?: 0f
        c.cx=mix(c.cx,field.cx*sx,map)
        c.cy=mix(c.cy,(field.cy-shift*.82f)*sy,map)
        c.focal=mix(c.focal,field.focal*field.scale*sx,map)*(1f-.052f*arc)
    }

    fun markers(c:Camera,opacity:Float):MapFrame {
        val sx=field.width/c.width
        val sy=field.height/c.height
        return MapFrame(field,paths.map { body ->
            val v=c.view(center(body))
            val k=c.focal/max(.1f,v.z)
            val y=(c.cy-k*v.y)*sy
            val radius=k*ratio(body)*sx
            val limb=body.path.lower(body.point)
            val drop=max(radius,limb*radius/body.size)
            val gap=if(body.world==World.Contact) 1.42f else 1.06f
            Marker(body.world,(c.cx+k*v.x)*sx,y,radius,y+drop+field.caption*gap)
        },opacity)
    }
}
