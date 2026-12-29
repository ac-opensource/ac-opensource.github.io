package io.github.acopensource.orbit

import java.nio.ShortBuffer
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.sin
import org.junit.Assert.*
import org.junit.Test

class ScoreTest {
    private val rest=Flight(Journey(World.Work),true,false).step(0f)
    private val silent=ShortBuffer.wrap(shortArrayOf(0,0,0,0))
    private val block=ShortArray(480)
    private fun peak()=block.maxOf { abs(it.toInt()) }

    @Test fun loopKeepsStereoAndFadesWithFocus() {
        val score=Score(ShortBuffer.wrap(shortArrayOf(4100,-2050,4100,-2050,4100,-2050)),silent,silent)
        fun play(level:Float,n:Int) {
            repeat(n) { score.render(block,rest,false,0,level) }
        }
        play(1f,1)
        assertTrue(abs(block.first().toInt())<3)
        play(1f,150)
        assertTrue(block.indices.step(2).all { block[it]>3000 && abs(block[it]+block[it+1]*2)<=1 })
        val full=peak()
        play(.19f,14)
        assertTrue(peak() in (full*.18f).toInt()..(full*.20f).toInt())
        play(0f,10)
        assertEquals(0,peak())
        play(1f,160)
        assertTrue(abs(peak()-full)<20)
        play(1f,10)
        assertTrue(abs(peak()-full)<20)
    }

    @Test fun releasePansTowardTheDestinationAndCancelledScrubsFadeOut() {
        val air=ShortBuffer.wrap(ShortArray(SAMPLE_RATE*4) { 9600 })
        for(direction in listOf(-1,1)) {
            val score=Score(silent,air,silent)
            repeat(75) { score.render(block,rest,false,0,1f) }
            val preview=rest.copy(to=rest.world.neighbor(direction),direction=direction,jump=.01f)
            score.render(block,preview,true,0,1f)
            assertEquals(0,peak())
            val moving=preview.copy(jump=.02f)
            repeat(6) { score.render(block,moving,false,0,1f) }
            val left=block[478].toInt()
            val right=block[479].toInt()
            assertTrue(left>0 && right>0 && (right-left)*direction>1500)
            repeat(20) { score.render(block,preview,true,0,1f) }
            assertEquals(0,peak())
        }
    }

    @Test fun audioQueueMovesTheCueButDoesNotRetimeAPassInProgress() {
        val impulse=ShortBuffer.wrap(ShortArray(SAMPLE_RATE*2) { if(it/2==20328) 12000 else 0 })
        fun peakFrame(queue:Float,changeRoute:Boolean=false):Int {
            val score=Score(silent,impulse,silent)
            score.latency=queue
            repeat(60) { score.render(block,rest,false,0,1f) }
            val moving=rest.copy(to=World.Logs,jump=.01f)
            repeat(90) { n ->
                if(changeRoute && n==10) score.latency=.18f
                score.render(block,moving,false,0,1f)
                val index=block.indexOfFirst { abs(it.toInt())>1000 }
                if(index>=0) return n*block.size/2+index/2
            }
            throw AssertionError("Flyby never reached the output")
        }
        val shortQueue=peakFrame(.06f)
        assertEquals(shortQueue,peakFrame(.06f,true))
        assertEquals(.12f,(shortQueue-peakFrame(.18f))/SAMPLE_RATE.toFloat(),.0002f)
    }

    @Test fun draggingTowardTheSurfaceHoldsTheFlybyUntilRelease() {
        val entry=ShortBuffer.wrap(ShortArray(SAMPLE_RATE*4) { 9200 })
        val mix=Score(silent,silent,entry)
        val baseline=Score(silent,silent,silent)
        val control=ShortArray(block.size)
        fun play(frame:Pose,drag:Boolean) {
            mix.render(block,frame,drag,0,1f)
            baseline.render(control,frame,drag,0,1f)
        }
        repeat(80) { play(rest,false) }
        repeat(120) { i ->
            play(rest.copy(landing=.55f*minOf(1f,i/45f)),true)
            assertArrayEquals(control,block)
        }
        repeat(10) { play(rest.copy(landing=.56f),false) }
        assertTrue(block.indices.any { block[it]-control[it]>4600 })
    }

    @Test fun arrivalSwellIsDelayedAndDoesNotRetriggerWhileReading() {
        val entry=ShortBuffer.wrap(ShortArray(SAMPLE_RATE*2) { 6400 })
        val score=Score(silent,silent,entry)
        score.render(block,rest,false,0,1f)
        val starting=rest.copy(landing=.01f)
        repeat(20) { score.render(block,starting,false,0,1f) }
        assertEquals(0,peak())
        repeat(42) { score.render(block,starting,false,0,1f) }
        assertTrue(peak()>1000)
        val reading=rest.copy(landing=1f,interior=true)
        repeat(230) { score.render(block,reading.copy(seconds=it*.01f),false,0,1f) }
        assertEquals(0,peak())
    }

    @Test fun readerGlideSoftensAndOpensTheBedWithoutSteppingOnReversal() {
        val bed=ShortBuffer.wrap(ShortArray(40) { (12000*sin(PI*(it/2)/10)).toInt().toShort() })
        val score=Score(bed,silent,silent)
        val reading=rest.copy(interior=true,landing=1f)
        fun play(glide:Float,n:Int):Int {
            val pose=reading.copy(glide=glide)
            repeat(n) { score.render(block,pose,false,0,1f) }
            return peak()
        }
        val base=play(0f,170)
        assertTrue(abs(play(1f,1)-base)<base*.03f)
        val down=play(1f,75)
        assertTrue(down in (base*.75f).toInt()..(base*.95f).toInt())
        assertTrue(abs(play(-1f,1)-down)<base*.05f)
        val up=play(-1f,75)
        assertTrue(up in (base*1.05f).toInt()..(base*1.25f).toInt())
        assertTrue(abs(play(0f,120)-base)<3)
    }

    @Test fun readerMotionCannotStartNewSoundsOrChangeFlightAndScrubMixes() {
        val clip=ShortBuffer.wrap(ShortArray(SAMPLE_RATE*4) { 5800 })
        val reading=rest.copy(interior=true,landing=1f)
        val noBed=Score(silent,clip,clip)
        repeat(150) {
            noBed.render(block,reading.copy(glide=if(it%2==0) 1f else -1f),false,0,1f)
            assertEquals(0,peak())
        }
        val score=Score(clip,clip,clip)
        val control=Score(clip,clip,clip)
        val baseline=ShortArray(block.size)
        val jumping=rest.copy(to=World.Logs,settled=false,jump=.4f,interior=true)
        for((pose,scrub) in listOf(rest to false,jumping to false,reading to true)) {
            repeat(40) {
                score.render(block,pose.copy(glide=1f),scrub,0,1f)
                control.render(baseline,pose,scrub,0,1f)
                assertArrayEquals(baseline,block)
            }
        }
    }
}
