package io.github.acopensource.orbit

import kotlin.math.*
import org.junit.Assert.*
import org.junit.Test

class OrbitalFieldTest {
    private val home=Journey(World.Work)
    private val frame=1f/60f
    private val portrait=Field(720f,1600f,0f,149f,720f,855f,1.75f,false)
    private val wide=Field(1600f,720f,33f,149f,518f,577f,1.75f,true)
    private val compact=Field(320f,640f,0f,81f,320f,275f,1f,false)

    private fun Camera.shot(p:Pose,f:Field,scale:Float=1f):List<Marker> {
        position(p,Port(field=f),f.width*scale,f.height*scale)
        return system!!.markers(this,1f).markers
    }

    @Test fun orbitBoundsProtectTheTextAndRingsOnBothAxes() {
        val camera=Camera()
        val homePose=Flight(home,true,false).step(0f)
        for(field in listOf(portrait,wide,compact)) {
            val font=field.caption
            for(i in 0 until 720) {
                val markers=camera.shot(homePose.copy(phase=i*PI.toFloat()/180f),field)
                assertEquals(World.entries,markers.map { it.world })
                for(m in markers) {
                    val half=when(m.world) {
                        World.Work,World.Logs -> 1.36f
                        World.About -> 1.58f
                        else -> 2.04f
                    }*font
                    assertTrue(m.x-half>field.left && m.x+half<field.right)
                    assertTrue(m.y-m.radius>field.top && m.caption+font*.54f<field.bottom)
                    for(other in markers) {
                        if(m===other) continue
                        val dx=max(0f,abs(other.x-m.x)-half)
                        val dy=max(0f,abs(other.y-m.caption)-font*.55f)
                        assertTrue("At $i° ${m.world} overlaps ${other.world}",hypot(dx,dy)>other.radius)
                        assertTrue(hypot(other.x-m.x,other.y-m.y)>m.radius+other.radius)
                    }
                }
                val ring=markers.single { it.world==World.Work }
                for(j in 0 until 48) {
                    val angle=j*PI.toFloat()/24
                    val x=1.99f*cos(angle)
                    val z=1.99f*sin(angle)
                    val y=-z*sin(.356f)
                    val view=camera.view(V(x*cos(.335f)-y*sin(.335f),x*sin(.335f)+y*cos(.335f),z*cos(.356f)))
                    val px=camera.cx+camera.focal*view.x/view.z
                    val py=camera.cy-camera.focal*view.y/view.z
                    assertTrue(px in field.left..field.right && py in field.top..field.bottom)
                    assertTrue("Ring crosses Work",py<ring.caption-font*.55f)
                }
            }
        }
    }

    @Test fun theSunIsAStableReferenceAndTheWorldsStaySeparatedAcrossBearings() {
        val short=Field(280f,408f,0f,81f,280f,226f,1f,false)
        val c=Camera()
        val opening=Flight(home,true,false).step(0f)
        for(f in listOf(portrait,wide,compact,short)) {
            val center=c.shot(opening,f).last()
            for(angle in 0 until 360) {
                val markers=c.shot(opening.copy(phase=angle*PI.toFloat()/180f),f)
                val sun=markers.last()
                assertEquals(World.Contact,sun.world)
                assertEquals(center.x,sun.x,.002f)
                assertEquals(center.y,sun.y,.002f)
                assertEquals(center.radius,sun.radius,.002f)
                for(body in markers.dropLast(1)) {
                    val dx=max(0f,abs(body.x-sun.x)-f.caption*2.04f)
                    val dy=max(0f,abs(body.caption-sun.y)-f.caption*.55f)
                    assertTrue("Overlapping Sun at $angle° on ${f.span}",hypot(dx,dy)>sun.radius)
                    for(other in markers) {
                        if(other===body) continue
                        val reach=if(body.world==World.Work) body.radius*2.02f else body.radius
                        val gap=hypot(body.x-other.x,body.y-other.y)-other.radius-reach
                        assertTrue("Crowded ${body.world} at $angle° on ${f.span}",gap>f.span*.111f)
                    }
                }
            }
        }
    }

    @Test fun eachFlightKeepsTheTappedPlanetInPlaceAtDepartureAndReversesToTheSameMap() {
        val c=Camera()
        for(field in listOf(portrait,wide)) for(world in World.entries) {
            val f=Flight(home,true,false)
            f.track=ScrollTrack(rotation=Rotation(1.82f,holding=true,focus=world))
            val start=c.shot(f.step(frame),field)
            val marker=start.single { it.world==world }
            f.track=ScrollTrack()
            f.target=Journey(world,true,1,1)
            val departure=f.step(0f)
            val next=c.shot(departure,field,.65625f)
            assertEquals(world,c.system!!.focus)
            val center=c.view(V.ZERO)
            assertEquals(marker.x,field.width*(c.cx+center.x*c.focal/center.z)/c.width,.01f)
            assertEquals(marker.y,field.height*(c.cy-center.y*c.focal/center.z)/c.height,.01f)
            for(i in start.indices) {
                assertEquals(start[i].x,next[i].x,.01f)
                assertEquals(start[i].y,next[i].y,.01f)
                assertEquals(start[i].radius,next[i].radius,.01f)
            }
            var landing=0f
            repeat(90) {
                val p=f.step(frame)
                assertEquals(world,p.world)
                assertTrue(p.landing>=landing && p.jump==0f)
                c.position(p,Port(field=field),field.width,field.height)
                assertTrue(c.eye.length>1f && c.focal.isFinite())
                landing=p.landing
            }
            assertEquals(1f,landing,0f)
            assertNull(c.system)
            f.target=home
            repeat(82) {
                val back=f.step(frame)
                assertTrue(back.jump==0f && back.landing<=landing)
                landing=back.landing
            }
            val arrived=f.step(0f)
            assertTrue(arrived.settled && !f.target.reading)
            val end=c.shot(arrived,field)
            for(i in start.indices) {
                assertEquals(start[i].x,end[i].x,field.span*.034f)
                assertEquals(start[i].y,end[i].y,field.span*.034f)
            }
        }
    }

    @Test fun idleLabelsStayWithinOnePixelAndNeverHoldBackAFadeOrResize() {
        val f=Flight(home,true,false)
        val camera=Camera()
        fun sample(layout:Field,opacity:Float):MapFrame {
            camera.position(f.step(frame),Port(field=layout),layout.width,layout.height)
            return camera.system!!.markers(camera,opacity)
        }
        var displayed=sample(portrait,1f)
        var commits=0
        repeat(360) {
            val next=sample(portrait,1f)
            if(!next.near(displayed)) {
                displayed=next
                commits++
            }
            for(i in displayed.markers.indices) {
                val label=displayed.markers[i]
                val actual=next.markers[i]
                assertTrue(hypot(label.x-actual.x,label.caption-actual.caption)<1f)
            }
        }
        assertTrue("Repeated unchanged display positions",commits in 1..180)
        assertFalse(sample(portrait,.98f).near(displayed))
        assertFalse(sample(wide,1f).near(displayed))
    }

    @Test fun releasingWhileReversingASwipeKeepsThePreviewContinuousAndLandsOnTheFinalChoice() {
        for(start in listOf(World.Work,World.Contact)) {
            val end=if(start==World.Work) World.Contact else World.Work
            val f=Flight(home,true,false)
            f.preview=start
            f.approach=.56f
            repeat(24) { f.step(frame) }
            f.preview=end
            f.approach=.29f
            val rewind=f.step(frame)
            assertEquals(start,rewind.focus)
            assertTrue(rewind.landing>.33f)
            f.target=Journey(end,true,level=1)
            f.preview=null
            f.approach=-1f
            val release=f.step(0f)
            assertEquals(start,release.focus ?: release.world)
            assertEquals(rewind.landing,release.landing,0f)
            repeat(120) {
                val p=f.step(frame)
                assertTrue(p.jump==0f)
                if(p.settled || p.landing>.75f) assertEquals(end,p.focus ?: p.world)
            }
            assertTrue(f.step(0f).settled)
        }
    }

    @Test fun returningToAScrolledSummaryDoesNotFlashTheMapBehindTheText() {
        for(world in World.entries) {
            val f=Flight(home,true,false)
            val deep=ScrollTrack(fold=1f,travel=1.13f,homeEdge=-.61f)
            f.track=deep
            repeat(102) { f.step(frame) }
            f.target=Journey(world,true,level=1)
            repeat(145) {
                val p=f.step(frame)
                if(p.landing>.35f) f.track=ScrollTrack()
            }
            assertTrue(f.step(0f).settled)
            f.target=home
            repeat(140) {
                val p=f.step(frame)
                if(p.world==World.Work && p.landing<.47f && (p.jump==0f || p.jump>.69f)) f.track=deep
                assertEquals("Returning from $world at frame $it",0f,p.map,.001f)
            }
            f.track=ScrollTrack(homeEdge=.57f)
            repeat(120) { f.step(frame) }
            assertEquals(1f,f.step(0f).map,.001f)
        }
    }

    @Test fun changingCourseToHomeInTransitPullsBackWithoutCuttingToTheMap() {
        val f=Flight(Journey(World.Logs,true,level=1),true,false)
        f.target=Journey(World.About,true,level=1)
        repeat(43) { f.step(frame) }
        val start=f.step(0f)
        assertTrue(start.jump in .1f.. .8f)
        f.target=home
        var last=start.map
        repeat(112) {
            val p=f.step(frame)
            assertTrue("Map jumped from $last to ${p.map}",abs(p.map-last)<.11f)
            last=p.map
        }
        assertEquals(1f,last,.001f)
        assertTrue(f.step(0f).settled)
    }

    @Test fun pausingFreezesTheBearingAndStillOpensEveryWorld() {
        val f=Flight(home,true,false)
        repeat(56) { f.step(frame) }
        f.motion=false
        val start=f.step(0f)
        assertTrue(start.phase>0f)
        for(world in World.entries) {
            f.target=Journey(world,true,1,1)
            val p=f.step(0f)
            assertTrue(p.settled && p.landing==1f && p.map==0f)
            assertEquals(world,p.world)
            f.target=home
            val returned=f.step(frame)
            assertEquals(start.phase,returned.phase,0f)
            assertTrue(returned.settled && returned.map==1f)
        }
    }
}
