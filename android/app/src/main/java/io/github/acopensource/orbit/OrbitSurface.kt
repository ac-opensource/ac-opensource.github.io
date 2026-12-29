package io.github.acopensource.orbit

import android.content.Context
import android.opengl.GLSurfaceView
import android.os.*
import android.view.Choreographer
import java.util.concurrent.atomic.AtomicBoolean
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.*

internal data class Controls(val goal:Journey,val motion:Boolean,val scrub:Float=0f,
    val inspect:Float=0f,val x:Float=0f,val y:Float=0f,val track:ScrollTrack=ScrollTrack(),val approach:Float=-1f,val preview:World?=null)

internal data class Hud(val target:Journey,val world:World,val landing:Float,val jump:Float,
    val title:Float,val settled:Boolean,val clear:Float=0f,val map:MapFrame?=null,val radial:Boolean=false)

internal class OrbitSurface(context:Context, initial:Controls, opening:Boolean, bearing:Float, private val audio:FlightSound,
    private val update:(Hud)->Unit) :
        GLSurfaceView(context), GLSurfaceView.Renderer {
    private val scene=Cosmos(context.assets)
    private val flight=Flight(initial.goal,initial.motion,opening,bearing)
    val bearing get()=flight.phase
    private val cadence=CameraClock()
    private val budget=FrameBudget()
    @Volatile var port=Port()
        set(value) { if (field!=value) { field=value; requestRender() } }
    @Volatile var input=initial
        set(value) {
            val reset=field.motion!=value.motion || field.goal!=value.goal || (value.approach<0f)!=(field.approach<0f)
            val wake=atRest && field.track!=value.track
            if(field.track!=value.track && value.track.moving) animateUntil=System.nanoTime()+215_000_000L
            if(field.motion!=value.motion) lastFrame=0
            if(reset) hud=null
            field=value
            if(reset || wake) {
                atRest=false
                pulses.post(restart)
            }
            if(!value.motion) requestRender()
        }
    @Volatile private var focused=false
    @Volatile private var lastFrame=0L
    @Volatile private var hud:Hud?=null
    @Volatile private var drifting=false
    @Volatile private var atRest=false
    @Volatile private var animateUntil=0L
    private val outstanding=AtomicBoolean(false)
    private val dispatch=Runnable {
        outstanding.set(false)
        hud?.let(update)
    }
    private var w=0
    private var h=0
    private var buffers=0
    private var paused=false
    private val timer=HandlerThread("Orbit vsync",Process.THREAD_PRIORITY_DISPLAY).apply { start() }
    private val pulses=Handler(timer.looper)
    private val clock by lazy(LazyThreadSafetyMode.NONE) { Choreographer.getInstance() }
    @Volatile private var refresh=0L
    @Volatile private var idleInterval=false
    private var delayed=false
    private var wasIdle=false
    private val redraw=object:Choreographer.FrameCallback {
        override fun doFrame(frameTimeNanos:Long) {
            if(!focused || !input.motion) return
            idleInterval=delayed
            refresh=frameTimeNanos
            val state=hud
            delayed=state?.settled==true && state.landing==1f && input.goal==state.target && input.approach<0f && !drifting && frameTimeNanos>=animateUntil
            atRest=delayed
            requestRender()
            if(delayed) clock.postFrameCallbackDelayed(this,30L)
            else clock.postFrameCallback(this)
        }
    }
    private val restart=Runnable {
        clock.removeFrameCallback(redraw)
        if(focused && input.motion) clock.postFrameCallback(redraw)
    }

    init {
        setEGLContextClientVersion(3)
        setEGLConfigChooser(8,8,8,8,24,0)
        preserveEGLContextOnPause=true
        setRenderer(this)
        renderMode=RENDERMODE_WHEN_DIRTY
        importantForAccessibility=IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    override fun onSizeChanged(width:Int,height:Int,oldw:Int,oldh:Int) {
        super.onSizeChanged(width,height,oldw,oldh)
        if(width>0 && height>0 && (width!=oldw || height!=oldh)) {
            val scale=min(1f, 960f/min(width,height))
            if(scale<1f) holder.setFixedSize((width*scale).roundToInt(),(height*scale).roundToInt())
            else if (min(oldw,oldh)>960) holder.setSizeFromLayout()
        }
    }

    fun touch() {
        if(!focused || !input.motion) return
        animateUntil=System.nanoTime()+245_000_000L
        if(atRest) {
            atRest=false
            pulses.post(restart)
        }
    }

    fun active(start:Boolean) {
        if(start==focused) return
        focused=start
        lastFrame=0
        refresh=0
        pulses.post(restart)
        if (start) {
            if(paused) onResume()
            paused=false
            if(!input.motion) requestRender()
        } else {
            paused=true
            onPause()
        }
    }

    fun release() {
        focused=false
        pulses.post { clock.removeFrameCallback(redraw) }
        timer.quitSafely()
        removeCallbacks(dispatch)
    }

    override fun onSurfaceCreated(gl:GL10?,config:EGLConfig?) {
        runCatching { Process.setThreadPriority(Process.THREAD_PRIORITY_DISPLAY) }
        scene.load()
        buffers=0
    }

    override fun onSurfaceChanged(gl:GL10?,width:Int,height:Int) {
        w=width
        h=height
        android.opengl.GLES30.glViewport(0,0,w,h)
        lastFrame=0
    }

    override fun onDrawFrame(gl:GL10?) {
        if(w<=0 || h<=0) return
        val controls=input
        val now=refresh.takeIf { it>0L } ?: System.nanoTime()
        val previous=lastFrame
        val starting=buffers<3 || previous==0L || !controls.motion
        val idle=idleInterval
        if(starting || idle!=wasIdle || flight.target!=controls.goal) cadence.reset()
        wasIdle=idle
        if(starting) budget.reset() else budget.sample(now-previous,idle)
        val dt=if(starting) 0f else cadence.step((now-previous)*1e-9f)
        flight.target=controls.goal
        flight.motion=controls.motion
        flight.scrub=controls.scrub
        flight.preview=controls.preview
        flight.approach=controls.approach
        flight.inspect=controls.inspect
        flight.tiltX=controls.x
        flight.tiltY=controls.y
        flight.track=controls.track
        flight.tuner=audio.receiver.tuning
        val p=flight.step(dt)
        drifting=p.gaze.z>0f || controls.track.gaze.z>0f || p.shift!=null || p.tune!=0f || flight.tuner>=0f || abs(p.fold-controls.track.fold)>.002f || abs(p.read-controls.track.fraction)>.001f ||
            p.travel!=controls.track.travel || abs(p.glide)>.005f || abs(p.passage-controls.goal.level)>.02f
        audio.sync(p,controls.scrub!=0f || controls.approach>=0f)
        val map=trace(if (buffers>0) "Orbit draw" else "Orbit first scene") {
            scene.draw(p,port,w,h,dt,budget.scale)
        }
        lastFrame=now
        if(buffers<3 && ++buffers<3) {
            if(!controls.motion) requestRender()
            return
        }
        val title=if(p.intro>0f) 1f-smooth(.015f,.49f,p.intro) else p.title
        val prior=hud?.map
        val still=p.settled && !controls.track.moving && !controls.track.rotation.holding && p.gaze.z==0f
        val labels=if(still && map!=null && prior!=null && map.near(prior)) prior else map
        val state=Hud(controls.goal,p.world,p.landing,p.jump,title,p.settled,p.gaze.z,labels,p.radial)
        if(state!=hud) {
            hud=state
            if(outstanding.compareAndSet(false,true)) post(dispatch)
        }
    }
}
