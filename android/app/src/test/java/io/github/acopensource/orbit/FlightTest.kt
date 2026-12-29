package io.github.acopensource.orbit

import org.junit.Assert.*
import org.junit.Test
import kotlin.math.min

class FlightTest {
    private val frame=1f/60
    private fun Flight.advance(count:Int):Pose {
        repeat(count){ step(frame) }
        return step(0f)
    }

    @Test fun missedAndDuplicateTicksDoNotTeleportOrFreezeTheCamera() {
        for(hz in listOf(60,90,120)) {
            val cadence=CameraClock()
            val tick=1f/hz
            val f=Flight(Journey(World.Work),true)
            var total=0f
            for(delta in listOf(1,1,1,1,2,0,1,1,3,1,1,1,1,1,1,1)) {
                val dt=cadence.step(tick*delta)
                assertTrue("Unexpected camera jump at $hz Hz",dt in tick*.74f..tick*1.51f)
                f.step(dt)
                total+=tick*delta
            }
            assertEquals(total,f.step(0f).seconds,.0001f)
            cadence.reset()
            assertEquals(tick*2,cadence.step(tick*2),.0001f)
        }
    }

    @Test fun directTransfersStayOutsideTheBodiesAndSettleWithoutIntermediateStops() {
        val camera=Camera()
        for (start in World.entries) for (end in World.entries) {
            if(start==end) continue
            val flight=Flight(Journey(start),true)
            flight.advance(120)
            flight.target=Journey(end)
            var closest=20f
            var lastDistance=0f
            repeat(99) {
                val pose=flight.step(frame)
                assertTrue(pose.world==start || pose.world==end)
                camera.position(pose,Port(),720f,1600f)
                assertTrue(camera.eye.length>1.05f)
                if(pose.from!=pose.to) {
                    val distance=(camera.eye-camera.destination).length
                    assertTrue(distance>1.05f)
                    closest=min(closest,camera.eye.length)
                    lastDistance=distance
                }
                assertTrue(camera.focal>0 && camera.focal.isFinite())
                assertEquals(0f,camera.up.dot(camera.forward),.00001f)
            }
            val arrived=flight.step(0f)
            assertTrue(arrived.settled)
            assertEquals(end,arrived.world)
            assertTrue(closest<2.65f)
            assertEquals(lastDistance,camera.eye.length,.03f)
        }
    }

    @Test fun interruptedApproachAndMidflightRetargetDoNotLeaveAReaderOverTheWrongWorld() {
        val flight=Flight(Journey(World.Work),true)
        flight.advance(150)
        flight.target=Journey(World.Work,true)
        val half=flight.advance(40)
        assertTrue(half.landing in .4f.. .65f)
        flight.target=Journey(World.Logs)
        assertTrue(flight.step(frame).landing<half.landing)
        val flying=flight.advance(53)
        assertTrue(flying.jump>0f)
        flight.target=Journey(World.Contact,true)
        repeat(245) {
            val pose=flight.step(frame)
            if(pose.landing>0f) assertEquals(World.Contact,pose.world)
        }
        val landed=flight.step(0f)
        assertTrue(landed.settled)
        assertEquals(1f,landed.landing,0f)
        flight.target=Journey(World.Contact)
        assertEquals(0f,flight.advance(70).landing,0f)
    }

    @Test fun coldLaunchCanBeSteeredBeforeTheIntroCompletes() {
        for(delay in listOf(0,17,60,99)) {
            val camera=Camera()
            val f=Flight(Journey(World.Work),true)
            f.advance(delay)
            repeat(186) { i ->
                if(i==0) f.inspect=1.09f
                if(i==12) { f.inspect=0f;f.scrub=-.38f }
                if(i==23) { f.scrub=0f;f.target=Journey(World.Contact,false,-1) }
                if(i==43) f.target=Journey(World.Contact,true,-1,1)
                val pose=f.step(frame)
                camera.position(pose,Port(),720f,1600f)
                assertTrue(camera.eye.length>1f && camera.forward.z.isFinite())
                if(pose.landing>0f) assertEquals(World.Contact,pose.world)
            }
            val end=f.step(0f)
            assertTrue(end.settled)
            assertEquals(1f,end.landing,0f)
            assertEquals(World.Contact,end.world)
        }
    }

    @Test fun earthAboveTheMoonAndEarthInFlightHaveIdenticalInitialProjection() {
        val rest=Flight(Journey(World.Resume),true,false).step(0f)
        val camera=Camera()
        for(second in listOf(0f,13f,45f,168f)) {
            val pose=rest.copy(seconds=second)
            camera.position(pose,Port(),720f,1600f)
            val apparent=camera.view(camera.earthrise)
            camera.position(pose.copy(to=World.About),Port(),720f,1600f)
            val actual=camera.view(camera.destination)
            assertTrue((apparent*4f-actual).length<.00001f)
            for(step in 0..150) {
                val u=step/150f
                camera.position(pose.copy(to=World.About,jump=u),Port(),720f,1600f)
                assertTrue(camera.eye.length>1.05f)
                assertTrue((camera.destination-camera.eye).length>1.05f)
                assertTrue(camera.view(camera.destination).z>1f)
            }
        }
    }

    @Test fun interruptedLunarFlightKeepsTheExistingPathUntilItHasTurnedBack() {
        val f=Flight(Journey(World.Resume),true,false)
        f.target=Journey(World.About)
        val away=f.advance(23)
        f.target=Journey(World.Contact)
        val turning=f.step(frame)
        assertEquals(away.to,turning.to)
        assertTrue(turning.jump in 0f..away.jump)
        val end=f.advance(140)
        assertTrue(end.settled)
        assertEquals(World.Contact,end.world)
    }

    @Test fun aNewHeadingKeepsTheFirstPlanetInPlaceUntilItLeavesView() {
        for(next in listOf(World.Logs,World.Contact)) {
            val f=Flight(Journey(World.Work),true,false)
            f.target=Journey(World.About)
            val prior=f.advance(38)
            val c=Camera()
            c.position(prior,Port(),720f,1600f)
            val before=c.view(c.arrival)
            f.target=Journey(next)
            val first=f.step(0f)
            assertEquals(World.About,first.diversion?.previous)
            c.position(first,Port(),720f,1600f)
            assertTrue((before-c.view(c.previousTarget)).length<.0001f)
            fun x(at:V):Float {
                val p=c.view(at)
                return (c.cx+c.focal*p.x/p.z)/c.width
            }
            assertFalse(x(c.arrival) in -.1f..1.1f)
            var outside=false
            repeat(28) {
                val moving=f.step(frame)
                c.position(moving,Port(),720f,1600f)
                if(moving.diversion!=null) outside=x(c.previousTarget) !in -.1f..1.1f
                else assertTrue(outside)
                assertTrue((c.arrival-c.eye).length>1.1f)
            }
            val end=f.advance(50)
            assertTrue(end.settled)
            assertEquals(next,end.world)
            assertEquals(1f,end.title,0f)
        }
    }

    @Test fun flyingPastASkippedStopNeverFlashesItsTitle() {
        val f=Flight(Journey(World.Work),true,false)
        f.target=Journey(World.Logs)
        f.advance(59)
        f.target=Journey(World.Contact)
        var passed=false
        repeat(150) {
            val pose=f.step(frame)
            if(pose.world==World.Logs) {
                passed=true
                assertEquals(0f,pose.title,.0001f)
            }
        }
        assertTrue(passed)
        val end=f.step(0f)
        assertTrue(end.settled)
        assertEquals(World.Contact,end.world)
        assertEquals(1f,end.title,0f)
    }

    @Test fun offSettlesAndFreezesImmediately() {
        val f=Flight(Journey(World.About),true)
        f.target=Journey(World.Resume)
        f.advance(35)
        f.motion=false
        val pose=f.step(0f)
        assertEquals(World.Resume,pose.world)
        assertTrue(pose.settled)
        assertEquals(pose,f.advance(30))
        f.target=Journey(World.Work,true)
        assertEquals(1f,f.step(0f).landing,0f)
    }

    @Test fun scrubbingCanBeCancelledOrReleasedIntoTheSameContinuousFlight() {
        val flight=Flight(Journey(World.Work),true)
        flight.advance(150)
        flight.scrub=.32f
        val preview=flight.advance(25)
        assertEquals(World.Logs,preview.to)
        assertTrue(preview.jump in .29f.. .34f)
        flight.scrub=0f
        val canceled=flight.advance(50)
        assertTrue(canceled.settled)
        assertEquals(World.Work,canceled.world)
        flight.scrub=-.36f
        val wrap=flight.advance(28)
        assertEquals(World.Contact,wrap.to)
        flight.target=Journey(World.Contact,direction=-1)
        flight.scrub=0f
        assertEquals(wrap.jump,flight.step(0f).jump,.00001f)
        val destination=flight.advance(95)
        assertTrue(destination.settled)
        assertEquals(World.Contact,destination.world)
    }

    @Test fun inspectionStaysAboveTerrainAndRestoresTheControls() {
        val camera=Camera()
        val f=Flight(Journey(World.Resume),true)
        f.advance(150)
        f.inspect=.72f
        f.tiltX=-.84f
        f.tiltY=.66f
        val look=f.advance(120)
        camera.position(look,Port(),720f,1600f)
        assertTrue(camera.eye.length in 1.05f..2.9f)
        assertEquals(0f,look.overlay,.01f)
        f.inspect=0f
        f.tiltX=0f
        f.tiltY=0f
        val releasing=f.step(frame)
        assertEquals(look.inspection,releasing.inspection,.012f)
        assertEquals(look.tiltX,releasing.tiltX,.012f)
        assertTrue(f.advance(19).inspection in .12f.. .36f)
        val rest=f.advance(100)
        assertEquals(1f,rest.overlay,.0001f)
        assertTrue(rest.settled)
    }

    @Test fun draggedDescentsAndLiftoffsStayOnPathAcrossReversalAndRelease() {
        val c=Camera()
        for(world in World.entries) {
            val orbit=Journey(world)
            val section=Journey(world,true,level=1)
            val flight=Flight(orbit,true,false)
            flight.approach=.58f
            val peek=flight.advance(47)
            assertTrue(peek.landing in .56f.. .60f)
            assertFalse(peek.settled)
            flight.approach=.14f
            val reverse=flight.advance(22)
            assertTrue(reverse.landing in .13f.. .19f)
            flight.approach=-1f
            assertTrue(flight.advance(22).settled)
            flight.approach=1f
            val last=flight.advance(60)
            assertTrue(last.landing in .6f.. .72f)
            c.position(last,Port(),720f,1600f)
            val eye=c.eye
            flight.approach=-1f
            flight.target=section
            val first=flight.step(0f)
            assertEquals(last.landing,first.landing,0f)
            c.position(first,Port(),720f,1600f)
            assertTrue((c.eye-eye).length<.0001f)
            assertTrue(flight.advance(54).settled)
            flight.approach=.37f
            val pull=flight.advance(40)
            assertTrue(pull.landing in .36f.. .38f)
            assertEquals(0f,pull.overlay,0f)
            flight.approach=-1f
            assertEquals(1f,flight.advance(70).landing,0f)
            flight.approach=.34f
            val leaving=flight.advance(47)
            flight.approach=-1f
            flight.target=orbit
            assertEquals(leaving.landing,flight.step(0f).landing,0f)
            val home=flight.advance(60)
            assertTrue(home.settled)
            assertEquals(1f,home.overlay,0f)
        }
    }

    @Test fun landingUsesATangentAtTheVisibleHorizon() {
        val camera=Camera()
        val flight=Flight(Journey(World.About),true)
        flight.advance(120)
        flight.target=Journey(World.About,true)
        repeat(88) {
            val pose=flight.step(frame)
            camera.position(pose,Port(),720f,1600f)
            assertTrue(camera.eye.length>1f)
        }
        val center=camera.view(V.ZERO)
        assertEquals(1f,kotlin.math.hypot(center.x,center.y),.0001f)
        assertTrue(center.z>0)
    }
}
