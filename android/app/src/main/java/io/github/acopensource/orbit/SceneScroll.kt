package io.github.acopensource.orbit

import android.content.Context
import android.view.MotionEvent
import android.view.ViewConfiguration
import android.view.HapticFeedbackConstants
import android.os.SystemClock
import android.widget.Space
import android.view.View
import android.widget.ScrollView
import kotlin.math.*

internal class SceneScroll(context:Context,private val motion:Boolean):ScrollView(context) {
    private class Layer(val view:View,val change:(Float,Float,Float)->Unit)
    private class Opening(val view:View,val end:Int,val power:Float,val lead:Int)
    private val openings=ArrayList<Opening>()
    private val layers=ArrayList<Layer>()
    private class Pending(val view:View,val start:()->Unit)
    private val pending=ArrayList<Pending>()
    private val unit=resources.displayMetrics.density
    private var touching=false
    private var coasting=false
    private var computing=false
    private var layingOut=false
    private var pulled=false
    private val slop=ViewConfiguration.get(context).scaledTouchSlop
    private var downX=0f
    private var downY=0f
    var map:MapLabels?=null
    private var pressedBody:World?=null
    private var rotating=false
    private var turn=Rotation()
    private var previousX=0f
    private var previousY=0f
    private var circling=false
    private var previousTime=0L
    private var spin=0f
    private var startScroll=0
    private var lastFling=0L
    private var direction=1f
    private var looking=false
    private var gaze=V.ZERO
    private var spread=0f
    private var magnification=0f
    private val dwell=Runnable { inspect() }
    var track=ScrollTrack()
        private set
    var follow:(ScrollTrack)->Unit={}
    var gesture=0L
        private set
    var inset=0
        set(value) {
            field=value
            setPadding(0,value,0,0)
        }
    var hero=0
    var summary=false

    init {
        isVerticalScrollBarEnabled=false
        isVerticalFadingEdgeEnabled=true
        setFadingEdgeLength((unit*51).roundToInt())
        isFillViewport=true
        overScrollMode=OVER_SCROLL_NEVER
        isSmoothScrollingEnabled=motion
    }

    fun layer(view:View,change:(Float,Float,Float)->Unit) {
        if(motion) layers.add(Layer(view,change))
    }

    fun opening(space:View,end:Int=0,power:Float=1f,lead:Int=0) {
        if(motion) openings.add(Opening(space,end,power,lead))
    }

    fun preload(view:View,start:()->Unit) {
        pending.add(Pending(view,start))
    }

    fun removeShots(root:View) {
        fun descendant(view:View):Boolean {
            var v:View?=view
            while(v!=null && v!==this) {
                if(v===root) return true
                v=v.parent as? View
            }
            return false
        }
        pending.removeAll { descendant(it.view) }
        layers.removeAll { descendant(it.view) }
        openings.removeAll { descendant(it.view) }
    }

    fun offset(view:View):Int {
        var v=view
        var y=0
        while(v!==this) {
            y+=v.top
            if(v.visibility==GONE) return Int.MIN_VALUE
            v=v.parent as? View ?: return Int.MIN_VALUE
            y-=v.scrollY
        }
        return y
    }

    fun planetAt(x:Float,y:Float)=if(y<inset) null else map?.hit(x,y,hero-scrollY)

    private fun clearAt(y:Float):Boolean {
        if(y<inset || !motion) return false
        if(pressedBody!=null) return true
        for(i in 0 until openings.size) {
            val window=openings[i]
            val space=window.view
            if(window.lead==0 && space !is Space) continue
            val top=offset(space)
            if(top< -space.height || space.height<slop*3) continue
            if(y>=top && y<=top+space.height-window.end) return true
        }
        return false
    }

    private fun cancelScroll() {
        val now=SystemClock.uptimeMillis()
        val cancel=MotionEvent.obtain(now,now,MotionEvent.ACTION_CANCEL,downX,downY,0)
        super.dispatchTouchEvent(cancel)
        cancel.recycle()
    }

    private fun inspect() {
        if(!touching || !isShown || !hasWindowFocus() || looking || rotating) return
        cancelScroll()
        map?.press(null)
        looking=true
        parent?.requestDisallowInterceptTouchEvent(true)
        performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
        look(V(0f,0f,1f))
    }

    private fun look(target:V) {
        gaze=target
        track=track.copy(moving=false,gaze=target,zoom=magnification)
        follow(track)
    }

    private fun release() {
        touching=false
        removeCallbacks(dwell)
        if(pressedBody!=null) {
            pressedBody=null
            map?.press(null)
            if(rotating) parent?.requestDisallowInterceptTouchEvent(false)
            rotating=false
            rotate(turn.copy(holding=false,speed=spin,focus=null))
        }
        if(!looking) return
        looking=false
        spread=0f
        magnification=0f
        parent?.requestDisallowInterceptTouchEvent(false)
        look(V.ZERO)
    }

    private fun rotate(value:Rotation) {
        turn=value
        track=track.copy(rotation=turn)
        follow(track)
    }

    private fun drag(event:MotionEvent) {
        if(!motion) return
        val interval=max(1,event.eventTime-previousTime)
        val scale=direction*3.4f/max(1,min(width,height))
        if(pressedBody!=World.Contact && abs(event.y-downY)>slop*1.6f) circling=true
        val delta=if(circling) map?.turn(previousX,previousY,event.x,event.y) ?: 0f else (event.x-previousX)*scale
        val rate=delta*1000/interval
        spin=mix(spin,rate.coerceIn(-4f,4f),.48f)
        previousTime=event.eventTime
        previousX=event.x
        previousY=event.y
        rotate(turn.copy(drag=turn.drag+delta))
    }

    override fun dispatchTouchEvent(event:MotionEvent):Boolean {
        val action=event.actionMasked
        val end=action==MotionEvent.ACTION_CANCEL || action==MotionEvent.ACTION_UP
        if(action==MotionEvent.ACTION_DOWN) {
            release()
            gesture++
            touching=true
            coasting=false
            pulled=false
            downX=event.x
            downY=event.y
            startScroll=scrollY
            pressedBody=if(event.eventTime-lastFling<64L) null else planetAt(downX,downY)
            pressedBody?.let {
                spin=0f
                direction=map?.clockwise(it) ?: 1f
                previousX=downX
                previousY=downY
                circling=false
                previousTime=event.eventTime
                map?.press(it)
                rotate(Rotation(holding=true,focus=it))
            }
            if(clearAt(downY)) postDelayed(dwell,ViewConfiguration.getLongPressTimeout().toLong())
        } else if(rotating) {
            if(action==MotionEvent.ACTION_MOVE && event.pointerCount==1) drag(event)
            else if(end || event.pointerCount>1) {
                if(action!=MotionEvent.ACTION_UP || event.eventTime-previousTime>90L) spin=0f
                release()
            }
            return true
        } else if(looking || action==MotionEvent.ACTION_POINTER_DOWN && clearAt(downY)) {
            if(end) {
                release()
                return true
            }
            if(!looking) {
                removeCallbacks(dwell)
                inspect()
            }
            if(!looking) return true
            val span=max(1f,min(width,height).toFloat())
            val pair=event.pointerCount==2
            val x=if(pair) .5f*(event.x+event.getX(1)) else event.x
            val y=if(pair) .5f*(event.y+event.getY(1)) else event.y
            if(pair) {
                val distance=hypot(event.x-event.getX(1),event.y-event.getY(1)).coerceAtLeast(1f)
                if(spread==0f) {
                    magnification=max(.22f,magnification)
                    downX=x-gaze.x*span*.47f
                    downY=y-gaze.y*span*.47f
                } else magnification=(magnification+(distance-spread)*1.63f/span).coerceIn(.06f,1.09f)
                spread=distance
            }
            if(action==MotionEvent.ACTION_MOVE || action==MotionEvent.ACTION_POINTER_DOWN) {
                look(V(((x-downX)/(.47f*span)).coerceIn(-1f,1f),((y-downY)/(.47f*span)).coerceIn(-1f,1f),1f))
            }
            if(pair && action==MotionEvent.ACTION_POINTER_UP) {
                val keep=1-event.actionIndex
                downX=event.getX(keep)-gaze.x*span*.47f
                downY=event.getY(keep)-gaze.y*span*.47f
                spread=0f
            }
            return true
        } else if(action==MotionEvent.ACTION_MOVE || event.pointerCount>1) {
            val dx=abs(event.x-downX)
            val dy=abs(event.y-downY)
            if(event.pointerCount>1 || dx>slop || dy>slop) {
                removeCallbacks(dwell)
                if(pressedBody!=null) {
                    if(event.pointerCount==1 && dx>1.16f*dy) {
                        cancelScroll()
                        parent?.requestDisallowInterceptTouchEvent(true)
                        map?.press(null)
                        rotating=true
                        drag(event)
                        return true
                    }
                    pressedBody=null
                    map?.press(null)
                    rotate(Rotation())
                }
            }
            pulled=true
        }
        val tap=pressedBody?.takeIf { action==MotionEvent.ACTION_UP && abs(event.x-downX)<=slop &&
            abs(event.y-downY)<=slop && scrollY==startScroll && map?.isShown==true }
        val result=super.dispatchTouchEvent(event)
        if(end) release()
        if(tap!=null) map?.select(tap)
        return result
    }

    override fun onWindowFocusChanged(hasWindowFocus:Boolean) {
        if(!hasWindowFocus) release()
        super.onWindowFocusChanged(hasWindowFocus)
    }

    override fun onDetachedFromWindow() {
        release()
        super.onDetachedFromWindow()
    }

    override fun fling(velocityY:Int) {
        coasting=true
        super.fling(velocityY)
    }

    override fun computeScroll() {
        computing=true
        super.computeScroll()
        computing=false
    }

    override fun onLayout(changed:Boolean,l:Int,t:Int,r:Int,b:Int) {
        layingOut=true
        super.onLayout(changed,l,t,r,b)
        layingOut=false
        render(false)
    }

    override fun onScrollChanged(x:Int,y:Int,oldX:Int,oldY:Int) {
        super.onScrollChanged(x,y,oldX,oldY)
        if(computing && coasting && y!=oldY) lastFling=SystemClock.uptimeMillis()
        if(!layingOut && y!=oldY) render(touching && pulled || computing && coasting)
    }

    fun update() = render(false)

    private fun render(direct:Boolean) {
        val h=height.toFloat()
        if(h<1f || childCount==0) return
        val root=getChildAt(0)
        val pos=scrollY.coerceAtLeast(0)
        val limit=max(1,root.bottom-height)
        val frameHeight=rootView.height.toFloat().coerceAtLeast(h)
        var holder:View=this
        var insetY=0
        while(holder.parent is View) {
            insetY+=holder.top
            holder=holder.parent as View
            insetY-=holder.scrollY
        }
        for(i in pending.lastIndex downTo 0) {
            val shot=pending[i].view
            val y=offset(shot)
            if(y<h*1.57f && y> -shot.height-h*.57f) pending.removeAt(i).start()
        }
        for(i in 0 until layers.size) {
            val layer=layers[i]
            val v=layer.view
            val y=offset(v)
            if(y>height+unit*132f || y< -v.height-unit*132f) continue
            val center=(y+v.height*.5f)/h
            val from=smooth(.713f,1.067f,y/h)
            val to=smooth(.286f,.071f,(y+v.height)/h)
            layer.change(((center-.52f)*2).coerceIn(-1.35f,1.35f),from,to)
        }
        var a=V.ZERO
        var b=V.ZERO
        var c=V.ZERO
        var d=V.ZERO
        for(i in 0 until openings.size) {
            val frame=openings[i]
            val top=offset(frame.view)+frame.view.translationY.roundToInt()
            if(top>height || top< -frame.view.height) continue
            val size=frame.view.height-frame.end
            if(size<=0) continue
            val mid=(insetY+top+(size-frame.lead)*.5f)/frameHeight
            val radius=(size+frame.lead)*.612f/frameHeight
            val gain=frame.power*smooth(.06f,.213f,mid+radius*.51f)*smooth(1.018f,.82f,mid-radius*.5f)
            if(gain<=d.z) continue
            val aperture=V(mid,radius,gain)
            when {
                gain>a.z -> { d=c;c=b;b=a;a=aperture }
                gain>b.z -> { d=c;c=b;b=aperture }
                gain>c.z -> { d=c;c=aperture }
                else -> d=aperture
            }
        }
        val fold=smooth(0f,max(unit*52,hero-unit*48),pos.toFloat())
        track=ScrollTrack(fold,(pos.toFloat()/limit).unit(),pos.toFloat()/max(h,resources.displayMetrics.heightPixels*.84f),
            motion && direct,Light(a,b,c,d),gaze,magnification,
            if(summary) (insetY+hero-pos)/frameHeight else null,turn)
        if(!motion) map?.dim(1f-smooth(0f,.10f,fold))
        follow(track)
    }
}
