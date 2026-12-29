package io.github.acopensource.orbit

import kotlin.math.*
import org.junit.Assert.*
import org.junit.Test

class ReaderOrbitTest {
    private val frame=1f/60f
    private fun Flight.waitFrames(n:Int):Pose {
        repeat(n) { step(frame) }
        return step(0f)
    }

    private fun camera(p:Pose,portrait:Boolean=true)=Camera().apply {
        if(portrait) position(p,Port(),720f,1600f) else position(p,Port(.25f,.48f),1600f,720f)
    }

    @Test fun overviewDescendsWithTheTextAndReturnsToTheWideShotWithoutOpeningWork() {
        val f=Flight(Journey(World.Work),true,false)
        val top=ScrollTrack(homeEdge=.57f)
        f.track=top
        val start=camera(f.step(0f))
        var last=0f
        for(i in 1..94) {
            val pos=i*.008f
            f.track=top.copy(fold=smooth(0f,.52f,pos),fraction=pos/6f,travel=pos,moving=true,homeEdge=.57f-pos)
            val p=f.step(frame)
            assertTrue(p.descent>=last && p.descent-last<.05f)
            assertTrue(camera(p).eye.length>1.045f)
            assertEquals(0f,p.landing,0f)
            assertEquals(f.track.homeEdge,p.homeEdge)
            last=p.descent
        }
        val end=f.waitFrames(102)
        assertEquals(1f,end.descent,.001f)
        assertFalse(f.target.reading)
        assertTrue((camera(end).eye-start.eye).length>1f)
        f.track=top
        val restored=f.waitFrames(125)
        assertEquals(0f,restored.descent,.001f)
        assertEquals(start.eye.length,camera(restored).eye.length,.001f)
    }

    @Test fun zoomFromAnOpenSectionNeverCrossesTerrainAndReleasesToTheReadingShot() {
        for(w in World.entries) {
            val f=Flight(Journey(w,true,level=1),true,false)
            val anchor=ScrollTrack(1f,.47f,2.72f)
            f.track=anchor
            f.waitFrames(90)
            f.track=anchor.copy(gaze=V(.27f,-.53f,1f))
            repeat(100) { i ->
                f.inspect=1.09f*(1f-abs(50-i)*.02f)
                val shot=f.step(frame)
                val lens=camera(shot)
                assertTrue("${w.label} ${lens.eye.length}",lens.eye.length>1.045f)
                assertTrue(lens.focal.isFinite() && lens.forward.z.isFinite())
                assertEquals(1f,shot.landing,0f)
                if(i==50) assertEquals(0f,shot.descent,0f)
            }
            f.inspect=0f
            f.track=anchor
            val end=f.waitFrames(103)
            assertEquals(1f,end.descent,.001f)
            assertEquals(anchor.travel,end.travel,0f)
            assertTrue(end.settled)
        }
    }

    @Test fun aScreenOfReadingTravelsEvenInAVeryLongArticleAndCoastsOnRelease() {
        val short=Flight(Journey(World.Logs,true,level=2),true)
        val long=Flight(short.target,true)
        for(i in 1..72) {
            short.track=ScrollTrack(1f,i/124f,i/72f,true)
            long.track=short.track.copy(fraction=i/4712f)
            val one=short.step(frame)
            val two=long.step(frame)
            assertEquals(one.travel,two.travel,.0001f)
            assertEquals(one.glide,two.glide,.0001f)
        }
        val before=long.step(0f)
        assertTrue(before.glide>.16f)
        assertTrue(before.travel in .82f.. .99f)
        val after=long.waitFrames(6)
        assertTrue(after.travel>before.travel && after.travel<1f)
        assertTrue(after.glide in 0f..before.glide)
        val stopped=long.waitFrames(95)
        assertEquals(1f,stopped.travel,0f)
        assertEquals(0f,stopped.glide,0f)
        for(i in 1..26) {
            long.track=ScrollTrack(1f,0f,1f-i/26f,true)
            long.step(frame)
        }
        assertTrue(long.step(0f).glide<-.42f)
    }

    @Test fun reopeningADeepPageStartsAtTheVisibleCameraAndDoesNotImitateFlinging() {
        for(w in World.entries) {
            val root=Journey(w,true,level=1)
            val f=Flight(root,true)
            val deep=ScrollTrack(1f,.81f,15.22f,false,Light(V(.42f,.115f,.93f)))
            f.track=deep
            val original=camera(f.waitFrames(141))
            f.target=root.copy(level=2)
            f.track=ScrollTrack()
            val first=camera(f.step(0f))
            assertTrue(w.body,(first.eye-original.eye).length<.00002f)
            assertEquals(original.bank,first.bank,.0001f)
            assertEquals(original.focal,first.focal,.01f)
            val detail=f.waitFrames(76)
            assertNull(detail.shift)
            val start=camera(detail)
            f.target=root
            f.track=deep
            val restore=f.step(frame)
            assertTrue(w.body,(start.eye-camera(restore).eye).length<.001f)
            assertEquals(0f,restore.glide,0f)
            val end=f.waitFrames(72)
            assertEquals(15.22f,end.travel,0f)
            assertEquals(.81f,end.read,.001f)
            assertEquals(0f,end.glide,0f)
            assertNull(end.shift)
        }
    }

    @Test fun allTrajectoriesStayClearOfSurfacesThroughBothScrollDirections() {
        for(w in World.entries) {
            val f=Flight(Journey(w,true,level=1),true)
            var last=camera(f.step(0f))
            var distance=0f
            repeat(1360) { i ->
                val screen=min(i,1360-i)/37f
                val opening=V((screen%1f),.18f,1f)
                f.track=ScrollTrack(smooth(0f,.36f,screen),screen/19f,screen,true,Light(opening))
                val p=f.step(frame)
                val c=camera(p)
                val stride=(c.eye-last.eye).length
                assertTrue("${w.body} at $i length ${c.eye.length}",c.eye.length>1.046f)
                assertTrue("${w.body} at $i step $stride",stride<.19f)
                assertEquals(1f,c.forward.length,.0001f)
                assertEquals(0f,c.forward.dot(c.right),.0001f)
                assertTrue(c.bank.isFinite() && c.focal>0)
                val landscape=camera(p,false)
                assertTrue(landscape.focal>0f && landscape.cy.isFinite())
                if(w==World.Contact) assertTrue((c.eye-V(.05f,-.019f,1.76f)).length>.47f)
                distance+=stride
                last=c
            }
            assertTrue("${w.body} motion $distance",distance>8f)
        }
    }

    @Test fun lookingAroundReleasesToTheSamePassWithoutChangingReadingProgress() {
        for(world in World.entries) {
            val f=Flight(Journey(world,true,level=2),true)
            val anchored=ScrollTrack(1f,.57f,4.31f,false,Light(V(.39f,.16f,1f)))
            f.track=anchored
            f.waitFrames(86)
            f.track=anchored.copy(gaze=V(.85f,-.9f,1f))
            val first=f.step(frame)
            assertTrue(first.gaze.z in .001f.. .15f)
            val held=f.waitFrames(63)
            assertEquals(f.track.gaze,held.gaze)
            assertEquals(anchored.travel,held.travel,0f)
            assertEquals(anchored.fraction,held.read,.0001f)
            assertEquals(0f,held.glide,0f)
            val eye=camera(held).eye
            val without=camera(held.copy(gaze=V.ZERO)).eye
            assertTrue(world.label,(eye-without).length>.22f)
            f.track=anchored
            val release=f.step(frame)
            assertTrue(release.gaze.z in .83f.. .9999f)
            val normal=f.waitFrames(91)
            assertEquals(V.ZERO,normal.gaze)
            assertEquals(anchored.travel,normal.travel,0f)
            assertEquals(anchored.fraction,normal.read,.0001f)
            assertNull(normal.shift)
        }
    }

    @Test fun freezingMotionStopsLookTuningCameraTravelAndPageHandoffs() {
        val f=Flight(Journey(World.Contact,true,level=1),true)
        f.tuner=.97f
        f.track=ScrollTrack(1f,.26f,.57f,true,gaze=V(1f,-1f,1f))
        assertTrue(f.waitFrames(45).tune>.74f)
        f.target=f.target.copy(level=2)
        assertNotNull(f.step(frame).shift)
        f.motion=false
        val parked=f.step(0f)
        f.track=ScrollTrack(.82f,.92f,7f,true,gaze=V(-1f,1f,1f))
        f.tuner=.035f
        val later=f.waitFrames(133)
        assertEquals(0f,later.glide,0f)
        assertEquals(0f,later.tune,0f)
        assertEquals(V.ZERO,later.gaze)
        assertEquals(0f,later.travel,0f)
        assertEquals(parked.seconds,later.seconds,0f)
        assertEquals(camera(parked).eye,camera(later).eye)
        assertNull(later.shift)
    }
}
