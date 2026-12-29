package io.github.acopensource.orbit

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.*
import android.util.TypedValue
import android.view.*
import android.view.animation.PathInterpolator
import android.widget.TextView
import kotlin.math.*

internal fun finishApproach(distance:Float,span:Float,elapsed:Long,density:Float)=
    distance>span*.245f || distance>span*.095f && distance/max(1L,elapsed)>.58f*density

internal const val HOME="Home"
internal val tabs=listOf(HOME)+World.entries.map { it.name }

internal fun summaryHeight(width:Int,height:Int,wide:Boolean):Int {
    if(wide) return 79
    if(height<530) return max(210,(height*.52f).roundToInt())
    val text=when {
        width<345 -> 409
        width<382 -> 393
        else -> 378
    }
    return minOf((height*.538f).roundToInt(),max(height-text,(height*.407f).roundToInt()),578)
}

internal class Home(context:Context,private val pick:(String)->Unit,private val viewport:(Port)->Unit):ViewGroup(context) {
    private val unit=resources.displayMetrics.density
    private val safe=Rect()
    private val shade=Paint()
    private val ink=Paint(Paint.ANTI_ALIAS_FLAG)
    private val size=Paint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface=resources.getFont(R.font.manrope_bold)
        textSize=100f
    }
    private val names=listOf(HOME)+World.entries.map { it.label }
    private val widths=names.map { size.measureText(it)/100f }
    private val words=names.mapIndexed { index,name ->
        object:TextView(context) {
            override fun getAccessibilityClassName()="android.widget.Button"
        }.apply {
            typeface=size.typeface
            includeFontPadding=false
            gravity=Gravity.CENTER
            maxLines=1
            text=name
            contentDescription=name
            isFocusable=true
            isSoundEffectsEnabled=false
            setShadowLayer(5*unit,0f,unit,Color.BLACK)
            setOnClickListener { pick(tabs[index]) }
            addView(this)
        }
    }
    private var active=0
    private var current=0f
    private var selectedColor=World.Work.tint
    private var rest=0f
    private var barY=0f
    private var leftEdge=0f
    private var tween:ValueAnimator?=null
    private var topFade=0f
    private var enabledBar=true
    private var keyboard=false

    init {
        setWillNotDraw(false)
        configure(HOME,false)
    }

    fun insets(rect:Rect,ime:Boolean) {
        if(safe!=rect) {
            safe.set(rect)
            if(width>0 && height>0) frame(width,height)
            requestLayout()
        }
        keyboard=ime
        visibility=if(enabledBar && !ime) VISIBLE else INVISIBLE
    }

    fun configure(key:String?,animated:Boolean) {
        val index=tabs.indexOf(key)
        enabledBar=index>=0
        visibility=if(enabledBar && !keyboard) VISIBLE else INVISIBLE
        if(index<0) return
        selectedColor=World.entries.getOrNull(index-1)?.tint ?: World.Work.tint
        words.forEachIndexed { i,word ->
            word.isSelected=i==index
            word.setTextColor(if(i==index) selectedColor else Pale)
        }
        if(active!=index || !animated) {
            active=index
            tween?.cancel()
            if(!animated || !isLaidOut) {
                current=index.toFloat()
                invalidate()
            } else {
                tween=ValueAnimator.ofFloat(current,index.toFloat()).apply {
                    duration=335
                    interpolator=PathInterpolator(.22f,.78f,.22f,1f)
                    addUpdateListener {
                        current=it.animatedValue as Float
                        invalidate()
                    }
                    start()
                }
            }
        }
    }

    fun present(hud:Hud) {
        val entered=if(!hud.target.reading && hud.jump==0f && hud.landing==0f && !hud.settled && hud.clear==0f)
            smooth(.01f,.74f,hud.title) else 1f
        alpha=entered*(1f-smooth(.02f,.65f,hud.clear))
    }

    override fun onDetachedFromWindow() {
        tween?.cancel()
        super.onDetachedFromWindow()
    }

    override fun onMeasure(widthSpec:Int,heightSpec:Int) {
        val w=MeasureSpec.getSize(widthSpec)
        val h=MeasureSpec.getSize(heightSpec)
        setMeasuredDimension(w,h)
        val available=(w-safe.left-safe.right).coerceAtLeast(1)
        val span=min(available.toFloat(),628*unit)
        val edge=if(span/unit>382f) 13f else if(span/unit>344f) 8f else 4f
        leftEdge=safe.left+(available-span)*.5f+unit*edge
        val short=h/unit<530
        val row=if(short) 48*unit else 58*unit
        val target=TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP,14.2f,resources.displayMetrics)
        val width=(span-2*unit*edge).coerceAtLeast(1f)
        val minimum=min(48f*unit,width/words.size)
        var px=min(target,18f*unit)
        fun slot(em:Float)=max(minimum,em*px+8f*unit)
        fun total()=widths.fold(0f) { sum,em -> sum+slot(em) }
        while(total()>width+.01f && px>8f*unit) px-=.5f
        val extra=(width-total())/words.size
        var last=leftEdge
        words.forEachIndexed { index,word ->
            word.setTextSize(TypedValue.COMPLEX_UNIT_PX,px)
            val next=last+slot(widths[index])+extra
            word.measure(MeasureSpec.makeMeasureSpec((next.roundToInt()-last.roundToInt()).coerceAtLeast(1),MeasureSpec.EXACTLY),
                MeasureSpec.makeMeasureSpec(row.roundToInt(),MeasureSpec.EXACTLY))
            last=next
        }
        rest=px*.89f
    }

    override fun onSizeChanged(w:Int,h:Int,oldw:Int,oldh:Int) {
        if(w>0 && h>0) frame(w,h)
    }

    private fun frame(w:Int,h:Int) {
        val available=(w-safe.left-safe.right).coerceAtLeast(1)
        val wide=available>h*1.27f && available>585*unit
        val short=h/unit<530
        val bottom=h-safe.bottom-(if(short) 0 else 7)*unit
        barY=bottom-unit*(if(short) 24 else 29)
        topFade=barY-unit*(if(short) 63 else 88)
        shade.shader=LinearGradient(0f,topFade,0f,bottom,
            intArrayOf(0x00010409,0x9b010309.toInt(),0xf6010308.toInt(),0xff010207.toInt()),
            floatArrayOf(0f,.31f,.62f,1f),Shader.TileMode.CLAMP)
        val spanPx=min(w,h).coerceAtLeast(1).toFloat()
        val top=safe.top.toFloat()
        val hero=summaryHeight((w/unit).roundToInt(),(h/unit).roundToInt(),false)*unit-(if(short) 0f else .03f*h)
        val center=if(wide) .523f*h else top+(.5f*hero+19f*unit)
        val radius=if(wide) .288f else min(.368f,(hero-30*unit)*.355f/spanPx).coerceAtLeast(.206f)
        val edge=if(wide) available*.326f else available.toFloat()
        val field=Field(w.toFloat(),h.toFloat(),safe.left.toFloat(),top+57f*unit,
            safe.left+edge,if(wide) barY-27f*unit else top+hero+(if(short) -3f*unit else .023f*h),unit,wide)
        viewport(Port((safe.left+available*(if(wide) .156f else .477f))/max(1,w),
            center/max(1,h)+.084f*spanPx/max(1,h),radius,launch=45.6f*unit/spanPx,field=field))
    }

    override fun onLayout(changed:Boolean,l:Int,t:Int,r:Int,b:Int) {
        var x=leftEdge.roundToInt()
        for(word in words) {
            val y=(barY-word.measuredHeight*.5f).roundToInt()
            word.layout(x,y,x+word.measuredWidth,y+word.measuredHeight)
            x+=word.measuredWidth
        }
    }

    override fun onDraw(canvas:Canvas) {
        canvas.drawRect(0f,topFade,width.toFloat(),height.toFloat(),shade)
        val lower=current.toInt()
        val t=current-lower
        val a=words[lower]
        val b=words[min(words.lastIndex,lower+1)]
        val x=mix(a.left+a.width*.5f,b.left+b.width*.5f,t)
        val extent=unit*(8f+9f*t*(1f-t))
        ink.color=selectedColor
        val y=barY+rest
        canvas.drawRoundRect(x-extent,y,x+extent,y+unit*1.55f,unit,unit,ink)
    }
}
