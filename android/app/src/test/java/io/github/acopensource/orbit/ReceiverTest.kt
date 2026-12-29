package io.github.acopensource.orbit

import kotlin.math.*
import org.junit.Assert.*
import org.junit.Test

class ReceiverTest {
    @Test fun untreatedPlaybackSurvivesBufferWrapAndStopClearsTheScope() {
        val radio=Receiver()
        val original=ShortArray(480) { if(it%2==0) 431 else -911 }
        val block=original.copyOf()
        val left=FloatArray(241)
        val right=FloatArray(241)
        assertFalse(radio.read(left,right,1f))
        repeat(175) { radio.process(block,2192) }
        assertArrayEquals(original,block)
        assertTrue(radio.read(left,right,1f))
        assertTrue(left.all { it==431f } && right.all { it== -911f })
        radio.reset()
        assertFalse(radio.read(left,right,1f))
        assertTrue(left.all { it==0f } && right.all { it==0f })
    }

    @Test fun dragEmphasizesTheSelectedFrequencyAndReleasesCleanly() {
        val dial=ln(220f/65f)/1.83f
        fun peak(hz:Int):Int {
            val input=ShortArray(4800) { (4200*sin(2*PI*hz*(it/2)/SAMPLE_RATE)).toInt().toShort() }
            val receiver=Receiver()
            receiver.tuning=dial
            val data=input.copyOf()
            fun play() {
                input.copyInto(data)
                receiver.process(data,0)
            }
            repeat(3) { play() }
            val value=data.maxOf { abs(it.toInt()) }
            receiver.tuning=-1f
            repeat(10) { play() }
            assertArrayEquals(input,data)
            return value
        }
        assertTrue(peak(220)>peak(70)*2)
    }
}
