package io.github.acopensource.orbit

import org.junit.Assert.*
import org.junit.Test

class FrameBudgetTest {
    private val frame=16_666_667L

    @Test fun theReaderClockAndIsolatedHitchesKeepFullDetail() {
        val budget=FrameBudget()
        repeat(380) {
            val idle=it%61<29
            val delay=if(it%18==0) frame*2 else 0L
            budget.sample((if(idle) frame*2 else frame)+delay,idle)
            assertEquals(1f,budget.scale,0f)
        }
    }

    @Test fun aRepeatedMissEveryThirdFrameAlsoTriggersRelief() {
        val budget=FrameBudget()
        repeat(12) {
            budget.sample(frame,false)
            budget.sample(frame,false)
            budget.sample(frame*2,false)
        }
        assertTrue(budget.scale<1f)
    }

    @Test fun repeatedMissesAdaptAndRecoverInStages() {
        val budget=FrameBudget()
        repeat(7) { budget.sample(frame*2,false) }
        val first=budget.scale
        assertTrue(first in .76f.. .94f)
        repeat(60) { budget.sample(frame*2,false) }
        val lowest=budget.scale
        assertTrue(lowest>=.62f && lowest<first)
        repeat(22) { budget.sample(frame,false) }
        assertEquals(lowest,budget.scale,0f)
        repeat(85) { budget.sample(frame,false) }
        assertEquals(first,budget.scale,0f)
        repeat(70) { budget.sample(frame*2,true) }
        assertEquals(1f,budget.scale,0f)
        repeat(70) { budget.sample(frame*3,true) }
        assertTrue(budget.scale<1f)
        budget.reset()
        assertEquals(1f,budget.scale,0f)
    }
}
