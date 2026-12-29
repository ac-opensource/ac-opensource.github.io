package io.github.acopensource.orbit

import android.animation.ValueAnimator
import android.database.ContentObserver
import android.graphics.Color.TRANSPARENT
import android.graphics.Rect
import android.os.*
import android.provider.Settings
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.widget.FrameLayout
import androidx.activity.*
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsControllerCompat
import kotlin.math.abs
import kotlin.math.sign

class MainActivity : ComponentActivity() {
    private val prefs by lazy { getSharedPreferences("orbit",MODE_PRIVATE) }
    private lateinit var surface:OrbitSurface
    private lateinit var home:Home
    private lateinit var root:FrameLayout
    private lateinit var audio:FlightSound
    private var reader:Reader?=null
    private var readerState:Bundle?=null
    private var catalog:Catalog?=null
    private var paused=false
    private var system=true
    private var speaker=false
    private var resumed=false
    private var navigationShown=false
    private var inScene=false
    private var world=World.Work
    private var sectionWorld=world
    private var veil:View?=null
    private val route get()=history.lastOrNull() ?: HOME
    private val history=ArrayList<String>()
    private val motion get()=system && !paused
    private val scaleKey=Settings.Global.ANIMATOR_DURATION_SCALE
    private val observer=object:ContentObserver(Handler(Looper.getMainLooper())) {
        override fun onChange(selfChange:Boolean) {
            system=Settings.Global.getFloat(contentResolver,scaleKey,1f)>0f
            navigate()
        }
    }
    private val back=object:OnBackPressedCallback(false) {
        private var lifting=false
        override fun handleOnBackStarted(backEvent:BackEventCompat) {
            lifting=motion && history.size==1 && reader?.ready==true
        }
        override fun handleOnBackProgressed(backEvent:BackEventCompat) {
            if(lifting) approach(1f-.69f*backEvent.progress)
        }
        override fun handleOnBackCancelled() {
            if(lifting) approach(-1f)
            lifting=false
        }
        override fun handleOnBackPressed() {
            lifting=false
            retreat()
        }
    }

    override fun onCreate(savedInstanceState:Bundle?) {
        super.onCreate(savedInstanceState)
        if(Build.VERSION.SDK_INT>=31) splashScreen.setOnExitAnimationListener { it.remove() }
        if(Build.VERSION.SDK_INT>=35) {
            WindowCompat.setDecorFitsSystemWindows(window,false)
            window.isNavigationBarContrastEnforced=false
        } else enableEdgeToEdge(SystemBarStyle.dark(TRANSPARENT),SystemBarStyle.dark(TRANSPARENT))
        WindowCompat.getInsetsController(window,window.decorView).apply {
            systemBarsBehavior=WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }
        paused=prefs.getBoolean("paused",false)
        speaker=prefs.getBoolean("sound",true)
        system=ValueAnimator.areAnimatorsEnabled()
        world=World.entries[savedInstanceState?.getInt("planet") ?: 0]
        sectionWorld=world
        savedInstanceState?.getStringArrayList("path")?.let { history.addAll(it) }
        audio=FlightSound(this)
        root=FrameLayout(this).apply { isMotionEventSplittingEnabled=false }
        val initial=Controls(Journey(world,history.isNotEmpty(),level=history.size),motion)
        surface=OrbitSurface(this,initial,savedInstanceState==null,savedInstanceState?.getFloat("bearing") ?: 0f,audio,::frame)
        home=Home(this,::select) { surface.port=it }
        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val bars=insets.getInsetsIgnoringVisibility(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            home.insets(Rect(bars.left,bars.top,bars.right,bars.bottom),insets.isVisible(WindowInsetsCompat.Type.ime()))
            insets
        }
        root.addView(surface)
        root.addView(home)
        if(savedInstanceState==null) veil=View(this).apply {
            setBackgroundResource(R.drawable.launch_sky)
            root.addView(this)
        }
        setContentView(root)
        onBackPressedDispatcher.addCallback(this,back)
        contentResolver.registerContentObserver(Settings.Global.getUriFor(scaleKey),false,observer)
        readerState=savedInstanceState?.getBundle("reader")
        ensureReader()
        showPage()
        configure()
        Thread({
            Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND)
            val data=Catalog.read(assets)
            runOnUiThread {
                if(!isDestroyed) {
                    catalog=data
                    reader?.supply(data)
                    configure()
                }
            }
        },"Orbit library").start()
    }

    private fun configure() {
        back.isEnabled=history.isNotEmpty()
        home.configure(route,motion)
    }

    override fun dispatchTouchEvent(ev:MotionEvent):Boolean {
        if(ev.actionMasked==MotionEvent.ACTION_DOWN) surface.touch()
        return super.dispatchTouchEvent(ev)
    }

    private fun approach(value:Float) {
        if(motion) surface.input=surface.input.copy(approach=value)
    }

    private fun steer(amount:Float) {
        if(!motion) return
        val preview=when {
            amount==0f -> -1f
            route!=HOME -> (1f-abs(amount)*.82f).coerceAtLeast(.49f)
            else -> (abs(amount)*.91f).coerceAtMost(.665f)
        }
        val focus=if(route!=HOME || amount==0f) null else if(amount>0f) World.Work else World.Contact
        surface.input=surface.input.copy(approach=preview,preview=focus)
    }

    private fun ensureReader() {
        if(reader==null) reader=Reader(this,root,::open,::retreat,::approach,readerState,::toggleSound,audio.receiver,
            ::pauseMotion,::nextTab,::steer) { track ->
            if(motion && reader?.path==route && world==sectionWorld && surface.input.track!=track)
                surface.input=surface.input.copy(track=track,inspect=track.zoom,x=track.gaze.x,y=-track.gaze.y)
        }
        reader?.supply(catalog)
    }

    private fun navigationBar(show:Boolean) {
        if(navigationShown==show) return
        navigationShown=show
        val bars=WindowInsetsCompat.Type.navigationBars()
        val controller=WindowCompat.getInsetsController(window,window.decorView)
        if(show) controller.show(bars) else controller.hide(bars)
    }

    private fun navigate(direction:Int=0) {
        val reading=history.isNotEmpty()
        val goal=Journey(world,reading,direction,history.size)
        val previous=surface.input
        val flying=motion && (world!=sectionWorld || (reader?.path==HOME)==reading)
        if(flying) {
            reader?.depart()
            navigationBar(false)
        }
        val track=if(motion && previous.motion) previous.track.copy(gaze=V.ZERO,zoom=0f,moving=false) else ScrollTrack()
        surface.input=Controls(goal,motion,track=track)
        if(!flying) showPage()
        configure()
    }

    private fun showPage() = trace("Orbit prepare page") {
        ensureReader()
        sectionWorld=world
        reader?.route(if(history.isEmpty()) listOf(HOME) else history.toList(),world,motion,system)
    }

    private fun frame(hud:Hud) {
        if(isDestroyed || hud.target != surface.input.goal) return
        if(!inScene) {
            inScene=true
            veil?.let { root.removeView(it) }
            veil=null
            audio.setEnabled(resumed && speaker)
        }
        home.present(hud)
        val atHome=history.isEmpty()
        val summaryFlight=atHome && hud.radial
        if((hud.world==world || summaryFlight) && reader?.path!=route &&
            (if(atHome) hud.landing<.47f && (hud.jump==0f || hud.jump>.69f) else hud.landing>.34f))
            showPage()
        val summary=reader?.path==HOME
        val alpha=when {
            hud.world!=sectionWorld && !(summary && hud.radial) -> 0f
            summary -> hud.title*(1f-smooth(.028f,.312f,hud.landing))
            else -> smooth(.675f,.993f,hud.landing)
        }
        val active=reader?.path==route && (hud.settled || hud.clear>0f || alpha>.91f)
        if(hud.settled) navigationBar(route !in tabs && hud.clear<.23f)
        reader?.reveal(alpha,active,hud.clear,hud.map)
    }

    private fun nextTab(direction:Int) {
        val index=tabs.indexOf(route)
        if(index>=0) select(tabs[(index+direction+tabs.size)%tabs.size],direction)
    }

    private fun select(key:String,direction:Int=0) {
        if(key==route) {
            if(reader?.ready==true) reader?.toTop()
            approach(-1f)
            return
        }
        val from=tabs.indexOf(route)
        val side=if(direction==0) (tabs.indexOf(key)-from).sign else direction
        home.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
        history.clear()
        if(key!=HOME) history.add(key)
        world=destination(key) ?: World.Work
        if(!motion) audio.tick()
        navigate(side)
    }

    private fun destination(path:String):World?=when(path.substringBefore('/')) {
        "Work","project","public","briefs" -> World.Work
        "Logs","post" -> World.Logs
        "About" -> World.About
        "Resume" -> World.Resume
        "Contact" -> World.Contact
        else -> null
    }

    private fun open(path:String) {
        if(path in tabs) return select(path)
        if(path in history) return
        val start=history.isEmpty()
        history.add(path)
        world=destination(path) ?: world
        if(!motion || !start && world==sectionWorld) audio.tick()
        navigate()
    }

    private fun retreat() {
        if(history.isEmpty()) return
        history.removeAt(history.lastIndex)
        world=history.asReversed().firstNotNullOfOrNull(::destination) ?: World.Work
        audio.tick()
        navigate()
    }

    private fun toggleSound():Boolean {
        speaker=!speaker
        prefs.edit().putBoolean("sound",speaker).apply()
        audio.setEnabled(resumed && speaker)
        audio.tick()
        configure()
        return speaker
    }

    private fun pauseMotion() {
        if(!system) return
        paused=!paused
        prefs.edit().putBoolean("paused",paused).apply()
        navigate()
    }

    override fun onConfigurationChanged(newConfig:android.content.res.Configuration) {
        super.onConfigurationChanged(newConfig)
        home.requestLayout()
        ViewCompat.requestApplyInsets(root)
        reader?.resized()
    }

    override fun onResume() {
        super.onResume()
        resumed=true
        audio.setEnabled(inScene && speaker)
        surface.active(true)
    }

    override fun onPause() {
        resumed=false
        audio.setEnabled(false)
        surface.active(false)
        steer(0f)
        super.onPause()
    }

    override fun onSaveInstanceState(outState:Bundle) {
        outState.putInt("planet",world.ordinal)
        outState.putFloat("bearing",surface.bearing)
        outState.putStringArrayList("path",ArrayList(history))
        reader?.let { outState.putBundle("reader",it.save()) }
        super.onSaveInstanceState(outState)
    }

    override fun onDestroy() {
        contentResolver.unregisterContentObserver(observer)
        surface.release()
        audio.close()
        reader?.close()
        super.onDestroy()
    }
}
