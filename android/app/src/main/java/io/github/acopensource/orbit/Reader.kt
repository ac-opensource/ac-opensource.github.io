package io.github.acopensource.orbit

import android.content.Context
import android.content.Intent
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.os.*
import android.util.LruCache
import android.util.TypedValue
import android.view.*
import android.view.animation.PathInterpolator
import android.view.inputmethod.InputMethodManager
import android.widget.*
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import java.lang.ref.WeakReference
import java.util.concurrent.Executors
import kotlin.math.*

internal class Library(private val context:Context) {
    private val workers=Executors.newFixedThreadPool(2)
    private val handler=Handler(Looper.getMainLooper())
    private val cache=object:LruCache<String,Bitmap>(20*1024*1024) {
        override fun sizeOf(key:String,value:Bitmap)=value.allocationByteCount
    }

    fun load(image:ImageView,src:String,alt:String,size:Int) {
        image.contentDescription=alt
        val key="$size:$src"
        image.tag=key
        cache.get(key)?.let { image.setImageBitmap(it);return }
        val ref=WeakReference(image)
        val assets=context.assets
        workers.execute {
            Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND)
            val options=BitmapFactory.Options().apply { inJustDecodeBounds=true }
            assets.open(src).use { BitmapFactory.decodeStream(it,null,options) }
            options.inJustDecodeBounds=false
            options.inSampleSize=1
            while(max(options.outWidth,options.outHeight)/options.inSampleSize>=2*size) options.inSampleSize*=2
            val data=assets.open(src).use { BitmapFactory.decodeStream(it,null,options) } ?: return@execute
            if(workers.isShutdown) return@execute
            cache.put(key,data)
            data.prepareToDraw()
            handler.post { ref.get()?.takeIf { it.tag==key }?.setImageBitmap(data) }
        }
    }
    fun close() {
        workers.shutdownNow()
        cache.evictAll()
        handler.removeCallbacksAndMessages(null)
    }
}

internal class Reader(private val context:Context,root:FrameLayout,private val open:(String)->Unit,
    private val back:()->Unit,private val approach:(Float)->Unit,saved:Bundle?,private val sound:()->Boolean,private val receiver:Receiver,
    private val pause:()->Unit,private val switchTab:(Int)->Unit,
    private val steer:(Float)->Unit,private val aim:(ScrollTrack)->Unit) {
    private val memory=saved ?: Bundle()
    private var transfer:Artwork?=null
    private val art=Library(context.applicationContext)
    private val pane=object:FrameLayout(context) {
        var interactive=false
        var entering=false
        private val rim=Paint()
        private val veil=Paint().apply { color=0x9902040a.toInt() }
        private var fade=0f
        private var depth=-1
        private var extent=-1
        override fun dispatchDraw(canvas:Canvas) {
            if(paddingTop>0) canvas.drawRect(0f,0f,width.toFloat(),paddingTop.toFloat(),veil)
            if(paddingBottom>0) {
                if(depth!=paddingBottom || extent!=height) {
                    depth=paddingBottom
                    extent=height
                    fade=height-depth-resources.displayMetrics.density*51f
                    rim.shader=LinearGradient(0f,fade,0f,height.toFloat(),0x0002040a,0xb802040a.toInt(),Shader.TileMode.CLAMP)
                }
                canvas.drawRect(0f,fade,width.toFloat(),height.toFloat(),rim)
            }
            super.dispatchDraw(canvas)
        }
        private val slop=ViewConfiguration.get(context).scaledTouchSlop
        private var overSky=false
        private var turning=false
        private var pulling=false
        private var x0=0f
        private var y0=0f
        private fun pull(ev:MotionEvent) {
            val dy=ev.rawY-y0
            val span=min(width,height).toFloat().coerceAtLeast(1f)
            if(ev.actionMasked==MotionEvent.ACTION_MOVE && ev.pointerCount==1) {
                approach((1f-(dy-slop)/span).coerceIn(.31f,1f))
                return
            }
            pulling=false
            if(ev.actionMasked==MotionEvent.ACTION_UP &&
                finishApproach(dy,span,ev.eventTime-ev.downTime,resources.displayMetrics.density)) {
                performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                back()
            } else approach(-1f)
        }
        private fun turn(ev:MotionEvent) {
            val dx=x0-ev.rawX
            val span=min(width,height).coerceAtLeast(1).toFloat()
            if(ev.actionMasked==MotionEvent.ACTION_MOVE && ev.pointerCount==1) {
                steer(dx/span)
                return
            }
            turning=false
            if(ev.actionMasked==MotionEvent.ACTION_UP &&
                finishApproach(abs(dx)*1.19f,span,ev.eventTime-ev.downTime,resources.displayMetrics.density))
                switchTab(if(dx>0) 1 else -1)
            else steer(0f)
        }
        override fun onInterceptTouchEvent(ev:MotionEvent):Boolean {
            val waiting=entering && (getChildAt(childCount-1)?.alpha ?: 0f)<.85f
            if(!interactive || transfer!=null || waiting) return true
            if(ev.actionMasked==MotionEvent.ACTION_DOWN) {
                val page=current
                val planet=page?.scroll?.planetAt(ev.x-paddingLeft,ev.y-paddingTop)
                overSky=planet==null && page!=null && page.kind in tabs && page.scroll.scrollY==0 &&
                    ev.y-paddingTop in page.dp(58).toFloat()..page.dp(page.header).toFloat()
                turning=false
                x0=ev.rawX
                y0=ev.rawY
                pulling=false
            } else if(ev.pointerCount>1) overSky=false
            else if(overSky && ev.actionMasked==MotionEvent.ACTION_MOVE) {
                val dy=ev.rawY-y0
                val dx=abs(ev.rawX-x0)
                if(dx>slop && dx>1.24f*abs(dy)) {
                    turning=true
                    turn(ev)
                    return true
                }
                if(path!=HOME && dy>slop && dy>1.14f*dx) {
                    pulling=true
                    pull(ev)
                    return true
                }
                if(dx>slop || dy < -slop) overSky=false
            }
            return super.onInterceptTouchEvent(ev)
        }
        override fun dispatchTouchEvent(event:MotionEvent):Boolean {
            val captured=(pulling || turning) && event.actionMasked!=MotionEvent.ACTION_DOWN
            super.dispatchTouchEvent(event)
            if(captured) {
                if(turning) turn(event) else pull(event)
            }
            return true
        }
    }.apply {
        id=R.id.reader
        alpha=0f
        isFocusableInTouchMode=true
        accessibilityLiveRegion=View.ACCESSIBILITY_LIVE_REGION_POLITE
    }
    private var pages=emptyList<String>()
    private var animated=true
    private var canAnimate=true
    private var section=World.Work
    private var current:Page?=null
    private var chart:MapFrame?=null
    private var catalog:Catalog?=null
    val path get()=pages.lastOrNull()
    val ready get()=pane.interactive && !pane.entering
    val visible get()=pane.visibility==View.VISIBLE && pane.alpha>0f

    init {
        root.addView(pane,1)
        ViewCompat.setOnApplyWindowInsetsListener(pane) { v,insets ->
            val bars=insets.getInsetsIgnoringVisibility(WindowInsetsCompat.Type.systemBars() or
                WindowInsetsCompat.Type.displayCutout())
            val bottom=insets.getInsets(WindowInsetsCompat.Type.ime() or WindowInsetsCompat.Type.displayCutout()).bottom
            v.setPadding(bars.left,bars.top,bars.right,max(bars.bottom,bottom))
            insets
        }
        ViewCompat.requestApplyInsets(pane)
    }

    fun save():Bundle {
        current?.save()
        return memory
    }

    fun supply(value:Catalog?) {
        if(catalog==value) return
        catalog=value
        if(path!=null && current==null) populate(false)
    }

    fun toTop() {
        current?.scroll?.apply { if(animated) smoothScrollTo(0,0) else scrollTo(0,0) }
    }

    fun route(routes:List<String>,destination:World,motion:Boolean,system:Boolean) {
        section=destination
        val same=routes==pages && motion==animated && system==canAnimate && current!=null
        val refresh=routes==pages
        animated=motion
        canAnimate=system
        if(same) return
        val forward=routes.size>pages.size
        current?.save()
        pages.filterNot { it in routes || it in tabs }.forEach(memory::remove)
        pages=routes
        pane.visibility=View.VISIBLE
        populate(forward,refresh)
    }

    fun resized() {
        current?.save()
        if(path!=null) populate(false,true)
    }

    private fun populate(forward:Boolean,immediate:Boolean=false) {
        val book=catalog ?: return
        val key=path ?: return
        val state=memory.getBundle(key) ?: Bundle().also { memory.putBundle(key,it) }
        transfer?.finish()
        val previous=current
        val prior=previous?.view
        val next=Page(context,book,art,key,state,animated,section,open,back,sound,receiver,
            if(canAnimate && key in tabs) pause else null) { track ->
            if(current===this && this@Reader.path==key && animated) this@Reader.aim(track)
        }
        if(!forward && previous?.kind=="figure" && next.kind=="About") next.focus=previous.focus
        current=next
        next.map?.present(chart)
        val target=next.view
        takeFocus()
        pane.addView(target)
        if(animated && pane.alpha==0f && pane.isHardwareAccelerated && next.scroll.parent!=null) {
            next.scroll.setLayerType(View.LAYER_TYPE_HARDWARE,null)
        }
        pane.entering=false
        prior?.animate()?.cancel()
        if(prior==null || !animated || pane.alpha<.01f || immediate) {
            if(prior!=null) pane.removeView(prior)
            return
        }
        val curve=PathInterpolator(.18f,.72f,.12f,1f)
        pane.entering=true
        prior.importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        val shared=Artwork.match(pane,previous,next,forward) {
            transfer=null
            if(current===next) pane.entering=false
        }
        if(shared!=null) {
            transfer=shared
            shared.start()
            return
        }
        val zoom=if(forward) 1.074f else .948f
        prior.animate().scaleX(zoom).scaleY(zoom).alpha(0f).setStartDelay(0L).setDuration(154L).setInterpolator(curve)
            .withEndAction { pane.removeView(prior) }.start()
        target.alpha=0f
        target.translationY=pane.height*(if(forward) .052f else -.036f)
        target.scaleX=if(forward) .96f else 1.044f
        target.scaleY=target.scaleX
        target.animate().scaleX(1f).scaleY(1f).translationY(0f).alpha(1f)
            .setInterpolator(curve).setStartDelay(78L).setDuration(314L)
            .withEndAction { if(current===next) pane.entering=false }.start()
    }

    fun reveal(f:Float,interactive:Boolean,clear:Float,map:MapFrame?) {
        if(pane.visibility!=View.VISIBLE) return
        pane.interactive=interactive
        chart=map
        current?.map?.present(map)
        pane.alpha=f*(1f-.999f*smooth(.03f,.72f,clear))
        current?.arrive(f)
        if(interactive) current?.focusSearch()
        pane.importantForAccessibility=if(interactive) View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
            else View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
    }
    private fun takeFocus() {
        val editing=pane.findFocus() is EditText
        pane.requestFocus()
        if(editing) context.getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(pane.windowToken,0)
    }
    fun depart() {
        pane.interactive=false
        if(visible) takeFocus()
    }
    fun close() {
        transfer?.finish()
        art.close()
    }
}

internal class Page(context:Context,val catalog:Catalog,val art:Library,val path:String,
    val state:Bundle,val motion:Boolean,val world:World,val open:(String)->Unit,val back:()->Unit,
    private val sound:()->Boolean,val receiver:Receiver,val pause:(()->Unit)?=null,val aim:Page.(ScrollTrack)->Unit):Studio(context) {
    val view=FrameLayout(context)
    private var controls:View?=null
    var queryField:EditText?=null
    private var approach=1f
    val kind=path.substringBefore('/')
    val key=path.substringAfter('/')
    val tint=world.tint
    val prefs=context.getSharedPreferences("orbit",Context.MODE_PRIVATE)
    val short=context.resources.configuration.screenHeightDp<530
    val width=context.resources.configuration.screenWidthDp
    val height=context.resources.configuration.screenHeightDp
    val wide=width>height*1.27f && width>585
    val margin=if(width<370) 20 else 26
    val left=if(wide) max((width*.338f).toInt(),width-644) else max(margin,(width-624)/2)
    val right=if(wide) max(margin,width/22) else left
    val scroll=SceneScroll(context,motion)
    val map=if(kind==HOME) MapLabels(context).also {
        it.onSelect(open)
        scroll.map=it
    } else null
    val content=column()
    private val ownTitle=kind=="project" || kind=="post" || kind=="About" || kind==HOME || kind=="menu"
    val header=when {
        kind==HOME -> summaryHeight(width,height,wide)
        kind=="menu" -> if(short) 77 else (height*.124f).roundToInt().coerceIn(85,164)
        kind=="briefs" -> 66
        wide || short -> if(ownTitle) 94 else 143
        ownTitle -> (height*.301f).roundToInt().coerceIn(162,356)
        else -> (height*.376f).roundToInt().coerceIn(208,412)
    }
    val actionBar=row()
    val images=mutableMapOf<String,ImageView>()
    val titles=mutableMapOf<String,TextView>()
    var headline:String?=null
    var focus:String?=null
    var featured=0
    fun picture(image:ImageView,src:String,alt:String,size:Int) {
        images[src]=image
        if(kind=="Work" || kind=="menu" || kind=="public" || kind==HOME) {
            image.contentDescription=alt
            scroll.preload(image) { art.load(image,src,alt,size) }
        } else art.load(image,src,alt,size)
    }
    val title=when(kind) {
        HOME -> "Andrew Concepcion"
        "menu" -> "Search"
        "post" -> "Field notes"
        "project" -> "Selected work"
        "credits" -> "Credits"
        "briefs" -> "Role briefs"
        "public" -> "Public builds"
        else -> world.title
    }

    init {
        view.isClickable=true
        if(kind=="gallery" || kind=="figure") gallery()
        else {
            chrome()
            if(kind in tabs) utilities() else addSpeaker()
            when(kind) {
                HOME -> overview()
                "Work","Logs","menu","public" -> index()
                "briefs" -> briefings()
                "About" -> about()
                "project" -> project()
                "post" -> article()
                "Resume" -> resume()
                "Contact" -> contact()
                "credits" -> credits()
            }
        }
        restoreReadingPosition()
    }

    fun focusSearch() {
        val field=queryField ?: return
        if(!field.isAttachedToWindow || !field.hasWindowFocus()) return
        queryField=null
        state.putBoolean("entered",true)
        if(field.requestFocus()) {
            field.post {
                if(field.hasFocus() && field.isAttachedToWindow)
                    context.getSystemService(InputMethodManager::class.java)?.showSoftInput(field,InputMethodManager.SHOW_IMPLICIT)
            }
        }
    }

    fun save() { saveReadingPosition() }

    fun arrive(f:Float) {
        if(f==1f && scroll.layerType!=View.LAYER_TYPE_NONE) scroll.setLayerType(View.LAYER_TYPE_NONE,null)
        if(f==approach || !motion) return
        approach=f
        val distance=1f-f
        controls?.apply {
            alpha=smooth(.39f,1f,f)
            translationY=-dp(13)*distance
        }
        if(scroll.parent==null) return
        val direction=if(world.ordinal%2==0) 1f else -1f
        scroll.pivotX=scroll.width*(.5f+.17f*direction)
        scroll.pivotY=scroll.height*.296f
        scroll.translationY=distance*scroll.height*.082f
        scroll.rotationX=-distance*9.8f
        scroll.rotation=distance*direction*2.7f
        scroll.scaleX=1f-.175f*distance
        scroll.scaleY=scroll.scaleX
    }

    fun actionButton(mark:Mark,desc:String,ink:Int=Paper,callback:()->Unit):Glyph {
        val key=icon(mark,ink,21)
        val box=FrameLayout(context)
        box.addView(key,FrameLayout.LayoutParams(dp(41),dp(41),Gravity.CENTER))
        box.action(desc,callback)
        key.importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO
        actionBar.put(box,48,48)
        return key
    }

    fun word(text:String,description:String=text,color:Int=Paper,width:Int=61,callback:()->Unit):TextView {
        val control=label(text,13.6f,color,bold,-.016f,1)
        control.setAutoSizeTextTypeUniformWithConfiguration(dp(10),min(dp(16),control.textSize.roundToInt()).coerceAtLeast(dp(11)),1,TypedValue.COMPLEX_UNIT_PX)
        control.gravity=Gravity.CENTER
        control.pad(4,0)
        control.action(description,callback)
        actionBar.put(control,width,48)
        return control
    }

    private fun utilities() {
        lateinit var speaker:TextView
        fun soundState(on:Boolean) {
            speaker.text=if(on) "Mute" else "Unmute"
            speaker.contentDescription=if(on) "Mute sound" else "Enable sound"
        }
        speaker=word("Mute",width=if(width<365) 51 else 64) { soundState(sound()) }
        soundState(prefs.getBoolean("sound",true))
        if(pause!=null) word(if(motion) "Pause" else "Play",if(motion) "Pause motion" else "Resume motion",width=if(width<365) 48 else 54,callback=pause)
        if(kind==HOME) word("Search",color=tint,width=if(width<365) 54 else 66) { open("menu") }
    }

    fun addSpeaker() {
        lateinit var control:Glyph
        fun refresh(on:Boolean) {
            control.mark=if(on) Mark.Speaker else Mark.Silent
            (control.parent as View).contentDescription=if(on) "Mute sound" else "Enable sound"
            control.invalidate()
        }
        control=actionButton(Mark.Speaker,"Mute sound") { refresh(sound()) }
        refresh(prefs.getBoolean("sound",true))
    }

    fun LinearLayout.copy(value:CharSequence,tint:Int=Pale,size:Float=16.7f,stage:SceneScroll=scroll) {
        val prose=label(value,size,tint,body,-.008f).apply {
            setLineSpacing(6*density,1f)
            setTextIsSelectable(true)
            if(value is android.text.Spanned) {
                setLinkTextColor(Blue)
                movementMethod=android.text.method.LinkMovementMethod.getInstance()
            }
        }
        put(prose)
        stage.layer(prose) { phase,enter,exit ->
            val tilt=if(stage.height>0) (prose.height.toFloat()/stage.height).coerceIn(0f,1f) else 1f
            val distance=enter-exit
            prose.translationY=density*(13f*distance+1.8f*phase)*(1f-.56f*tilt)
            prose.alpha=1f-.27f*enter-.24f*exit
        }
    }

    fun LinearLayout.entry(title:String,detail:String?=null,mark:Mark=Mark.Next,color:Int=Blue,
        stage:SceneScroll=scroll,callback:()->Unit):TextView {
        val cell=row()
        cell.pad(0,19)
        val text=column()
        val limit=dp((this@Page.width-this@Page.left-this@Page.right-34).coerceAtLeast(92))
        val name=label(title,if(title.contains("@")) 20f else 23f,Paper,mediumFace,-.03f)
            .apply {
                maxWidth=limit
                if(title==EMAIL && paint.measureText(title)>limit) {
                    this.text=title.replace("@","\n@")
                    contentDescription=title
                }
            }
        text.put(name,FIT)
        if(detail!=null) {
            text.gap(5)
            text.put(label(detail,13.3f,Soft,body).apply { maxWidth=limit },FIT)
        }
        if(kind=="menu") cell.put(text,0,FIT,1f) else cell.put(text,FIT,FIT)
        cell.gap(10)
        cell.put(icon(mark,color,18),22,30,gravity=Gravity.TOP)
        cell.action(if(kind=="menu" && detail!=null) "$title, $detail" else "",callback)
        put(cell)
        lift(cell,.7f,stage)
        return name
    }
    fun LinearLayout.external(title:String,url:String,color:Int=Blue) {
        entry(title,mark=Mark.External,color=color) {
            invoke(Intent(Intent.ACTION_VIEW,android.net.Uri.parse(url)))
        }
    }

    fun LinearLayout.sky(space:Int,power:Float=.84f,stage:SceneScroll=scroll) {
        val v=Space(context)
        put(v,FULL,if(short) min(space,62) else space)
        stage.opening(v,0,power)
    }

    fun lift(item:View,depth:Float=1f,stage:SceneScroll=scroll) {
        stage.layer(item) { _,incoming,outgoing ->
            item.translationY=density*depth*(28f*incoming-14f*outgoing)
            item.alpha=1f-.72f*incoming-.72f*outgoing
        }
    }

    fun LinearLayout.chapter(value:String,size:Int=34,stage:SceneScroll=scroll,opening:Boolean=false) {
        val title=label(value,size.toFloat(),Paper,headlineFace,-.044f,balanced=opening)
        title.cameraDistance=dp(1470).toFloat()
        title.setLineSpacing(0f,.965f)
        if(opening) {
            headline=value
            titles[value]=title
        }
        title.isHeading()
        put(title)
        stage.layer(title) { _,enter,exit ->
            title.translationY=density*(39f*enter-22f*exit)
            title.pivotX=title.width*.117f
            title.pivotY=title.height*.55f
            title.scaleX=1f-.16f*enter+.055f*exit
            title.scaleY=title.scaleX
            title.rotationX=-10f*enter+5f*exit
            title.alpha=1f-.72f*enter-.69f*exit
        }
    }

    private fun chrome() {
        val col=column()
        val crest=FrameLayout(context)
        val top=row()
        controls=top
        scroll.cameraDistance=dp(1940).toFloat()
        if(!ownTitle && kind!="briefs") {
            val headline=label(title,if(short) 38f else 47f,Paper,headlineFace,-.055f,1)
            headline.isHeading()
            headline.setShadowLayer(17f,0f,2f,Color.BLACK)
            headline.pad(left,0,right,7)
            headline.setAutoSizeTextTypeUniformWithConfiguration(dp(21),max(dp(22),headline.textSize.roundToInt()),
                1,TypedValue.COMPLEX_UNIT_PX)
            crest.addView(headline,FrameLayout.LayoutParams(FULL,dp(if(short) 66 else 83),Gravity.BOTTOM))
            scroll.layer(headline) { _,_,_ ->
                val f=smooth(0f,dp(header-59).toFloat(),scroll.scrollY.toFloat())
                headline.translationY=f*dp(17)
                headline.alpha=1f-smooth(.37f,.87f,f)
            }
        }
        scroll.opening(crest,dp(if(ownTitle) 0 else 72),if(kind=="Contact") 1.44f else 1f,dp(58))
        col.put(crest,FULL,header-58)
        content.pad(left,6,right,if(kind in tabs) (if(short) 99 else 151) else if(short) 64 else 118)
        content.clipToPadding=false
        content.clipChildren=false
        col.put(content,FULL,FIT,1f)
        scroll.addView(col,FrameLayout.LayoutParams(FULL,FIT))
        val still=if(kind==HOME && !motion) View(context).apply {
            setBackgroundColor(0xbf00030a.toInt())
            alpha=0f
            view.addView(this)
        } else null
        view.addView(scroll)
        map?.let { view.addView(it) }
        val shade=View(context)
        shade.background=GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
            intArrayOf(0xdf010309.toInt(),0xb402050a.toInt(),0x01020509))
        view.addView(shade,FrameLayout.LayoutParams(FULL,dp(97),Gravity.TOP))
        top.pad(if(kind in tabs) margin else 11,5,if(width<365) 6 else 12,5)
        if(kind !in tabs) {
            val backKey=icon(Mark.Back,Paper,24)
            backKey.action("Back") { back() }
            top.put(backKey,48,48)
            top.gap(8)
        }
        val name=if(kind=="menu" || kind=="credits") "PORTFOLIO" else world.body.uppercase()
        val scope=FrameLayout(context)
        fun caption(text:TextView)=text.apply {
            setShadowLayer(10f,0f,1f,Color.BLACK)
            gravity=Gravity.CENTER_VERTICAL
            setAutoSizeTextTypeUniformWithConfiguration(dp(10),textSize.roundToInt().coerceAtLeast(dp(10)+1),
                1,TypedValue.COMPLEX_UNIT_PX)
            scope.addView(this,FrameLayout.LayoutParams(FULL,FULL))
        }
        val fixed=ownTitle || kind=="briefs"
        val planet=if(fixed) null else caption(label(name,11f,tint,mono,.19f,1))
        val section=caption(label(title,18f,Paper,headlineFace,-.026f,1))
        val progress=View(context).apply {
            setBackgroundColor(tint)
            alpha=.86f
            pivotX=0f
            scaleX=0f
            importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        scope.addView(progress,FrameLayout.LayoutParams(FULL,max(1,dp(1)),Gravity.BOTTOM))
        fun showHeading(f:Float) {
            val amount=if(fixed) 1f else if(motion) smooth(.59f,.84f,f) else if(f>.68f) 1f else 0f
            planet?.apply {
                val vanish=if(motion) smooth(.382f,.588f,f) else amount
                alpha=1f-vanish
                translationY=-vanish*dp(12)
                visibility=if(vanish>.96f) View.INVISIBLE else View.VISIBLE
            }
            section.alpha=amount
            section.translationY=(1f-amount)*dp(16)
            section.visibility=if(amount==0f) View.INVISIBLE else View.VISIBLE
            shade.alpha=.64f+.36f*f
        }
        showHeading(0f)
        top.put(scope,0,48,1f)
        top.gap(if(width<365) 4 else 11)
        top.put(actionBar,FIT,FIT)
        view.addView(top,FrameLayout.LayoutParams(FULL,dp(58),Gravity.TOP))
        scroll.inset=dp(58)
        scroll.hero=dp(header)
        scroll.summary=kind==HOME
        scroll.follow={ track ->
            showHeading(track.fold)
            still?.alpha=smooth(0f,.10f,track.fold)
            progress.scaleX=track.fraction
            aim(track)
        }
    }
}
