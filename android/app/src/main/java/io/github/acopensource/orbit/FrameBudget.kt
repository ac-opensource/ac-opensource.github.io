package io.github.acopensource.orbit

internal class FrameBudget {
    var scale=1f
        private set
    private var overload=0
    private var recovery=0
    private var recent=0

    fun reset() {
        scale=1f
        overload=0
        recovery=0
        recent=0
    }

    fun sample(interval:Long,idle:Boolean) {
        if(interval<=0L) return
        val period=if(idle) 33_333_333L else 16_666_667L
        val late=interval>period+8_000_000L
        if(recent>0) { recent--; return }
        overload=if(late) overload+4 else (overload-1).coerceAtLeast(0)
        recovery=if(late) (recovery-6).coerceAtLeast(0) else (recovery+1).coerceAtMost(96)
        if(overload>=22 && scale>.7f) {
            scale=if(scale==1f) .8125f else .65625f
        } else if(scale<1f && recovery>=(if(idle) 36 else 96)) {
            scale=if(scale<.7f) .8125f else 1f
        } else {
            overload=overload.coerceAtMost(22)
            return
        }
        overload=0
        recent=11
        recovery=0
    }
}
