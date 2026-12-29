package io.github.acopensource.orbit

import android.content.*
import android.content.res.ColorStateList
import android.graphics.*
import android.graphics.drawable.*
import android.text.TextUtils
import android.util.TypedValue
import android.view.*
import android.widget.*
import kotlin.math.*

internal const val Night = -0xfaf6ed
internal const val Paper = -0x90701
internal const val Soft = -0x50432f
internal const val Pale = -0x2a2114
internal const val Line = 0x2cc0d4f4
internal const val Blue = -0x712701
internal const val FIT = ViewGroup.LayoutParams.WRAP_CONTENT
internal const val FULL = ViewGroup.LayoutParams.MATCH_PARENT

internal enum class Mark { Work,Logs,About,Resume,Mail,Next,Back,External,Close,Search,Save,Saved,Copy,Check,Plus,Minus,Speaker,Silent }

internal class Glyph(context:Context, var mark:Mark, private val ink:Int, private val size:Int=22) : View(context) {
    private val p=Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color=ink; strokeWidth=1.7f; strokeJoin=Paint.Join.ROUND; strokeCap=Paint.Cap.ROUND
    }
    private val path=Path()
    private fun Canvas.lines(vararg xy:Int) {
        path.rewind()
        path.moveTo(xy[0].toFloat(),xy[1].toFloat())
        for(i in 2 until xy.size step 2) path.lineTo(xy[i].toFloat(),xy[i+1].toFloat())
        drawPath(path,p)
    }

    override fun onDraw(canvas:Canvas) {
        val px = size*resources.displayMetrics.density
        canvas.save()
        canvas.translate((width-px)/2f,(height-px)/2f)
        canvas.scale(px/24f,px/24f)
        p.style=Paint.Style.STROKE
        with(canvas) {
            when(mark) {
                Mark.Speaker, Mark.Silent -> {
                    lines(3,9,7,9,12,5,12,19,7,15,3,15,3,9)
                    if(mark==Mark.Speaker) {
                        drawArc(9f,6f,17f,18f,-50f,100f,false,p)
                        drawArc(9f,3f,21f,21f,-53f,106f,false,p)
                    } else { lines(16,10,21,15);lines(16,15,21,10) }
                }
                Mark.Back -> { lines(11,4,3,12,11,20);lines(3,12,21,12) }
                Mark.Next -> { lines(13,4,21,12,13,20);lines(3,12,21,12) }
                Mark.Check -> lines(4,12,10,18,20,6)
                Mark.External -> { lines(5,19,19,5);lines(6,5,19,5,19,18) }
                Mark.Close -> { lines(5,5,19,19);lines(5,19,19,5) }
                Mark.Search -> { drawCircle(10.5f,10.5f,7.2f,p);lines(16,16,21,21) }
                Mark.Save,Mark.Saved -> {
                    if(mark==Mark.Saved) p.style=Paint.Style.FILL
                    lines(5,3,19,3,19,21,12,16,5,21,5,3)
                }
                Mark.Copy -> { drawRoundRect(8f,8f,21f,21f,2f,2f,p);lines(4,16,3,16,3,3,16,3,16,4) }
                Mark.Plus,Mark.Minus -> { lines(4,12,20,12); if(mark==Mark.Plus) lines(12,4,12,20) }
                Mark.Mail -> { drawRoundRect(2f,5f,22f,19f,2.5f,2.5f,p);lines(3,7,12,13,21,7) }
                Mark.Work -> { drawRoundRect(2.5f,6f,21.5f,20f,2.5f,2.5f,p);lines(8,6,8,3,16,3,16,6);lines(3,11,12,13,21,11) }
                Mark.About -> { drawCircle(12f,7f,4.2f,p);drawArc(4f,14f,20f,28f,180f,180f,false,p) }
                Mark.Resume -> { lines(5,3,14,3,19,8,19,21,5,21,5,3);lines(14,3,14,8,19,8);lines(9,13,15,13) }
                Mark.Logs -> { drawRoundRect(4f,3f,20f,21f,2f,2f,p);lines(8,8,16,8);lines(8,12,16,12);lines(8,16,13,16) }
            }
        }
        canvas.restore()
    }
}

internal open class Studio(val context:Context) {
    val headlineFace=context.resources.getFont(R.font.grotesk_bold)
    val mediumFace=context.resources.getFont(R.font.grotesk_medium)
    val body=context.resources.getFont(R.font.manrope_medium)
    val bold=context.resources.getFont(R.font.manrope_bold)
    val mono:Typeface=Typeface.create(Typeface.MONOSPACE,Typeface.BOLD)
    val density=context.resources.displayMetrics.density
    fun dp(v:Int)=(v*density).roundToInt()
    fun dim(v:Int)=if(v>0) dp(v) else v
    fun translucent(color:Int,alpha:Int)=color and 0xffffff or (alpha shl 24)
    fun rounded(fill:Int=0,border:Int=0,radius:Int=16)=GradientDrawable().apply {
        setColor(fill)
        if(border!=0) setStroke(max(1,(.86f*density).roundToInt()),border)
        cornerRadius=dp(radius).toFloat()
    }
    fun View.pad(x:Int,y:Int=x,end:Int=x,bottom:Int=y) {
        setPadding(dp(x),dp(y),dp(end),dp(bottom))
    }
    fun View.action(label:String="",callback:()->Unit) {
        if(label.isNotBlank()) contentDescription=label
        isFocusable=true
        isSoundEffectsEnabled=false
        foreground=RippleDrawable(ColorStateList.valueOf(0x20dde5f5),null,null).apply { radius=dp(49) }
        setOnClickListener { callback() }
    }
    fun label(value:CharSequence,size:Float,tint:Int=Paper,font:Typeface=headlineFace,track:Float=0f,
        max:Int=Int.MAX_VALUE,balanced:Boolean=false) =
        (if(balanced) TextView(context,null,0,R.style.OrbitHeading) else TextView(context)).apply {
        text=value
        setTextColor(tint)
        typeface=font
        setTextSize(TypedValue.COMPLEX_UNIT_SP,size)
        letterSpacing=track
        setShadowLayer(5f*density,0f,density,0xaa000308.toInt())
        includeFontPadding=false
        if(max!=Int.MAX_VALUE) {
            maxLines=max
            ellipsize=TextUtils.TruncateAt.END
        }
    }
    fun column()=LinearLayout(context).apply { orientation=LinearLayout.VERTICAL }
    fun row()=LinearLayout(context).apply { orientation=LinearLayout.HORIZONTAL;isBaselineAligned=false;gravity=Gravity.CENTER_VERTICAL }
    fun LinearLayout.put(v:View,w:Int=FULL,h:Int=FIT,weight:Float=0f,gravity:Int=-1) {
        addView(v,LinearLayout.LayoutParams(dim(w),dim(h),weight).apply { this.gravity=gravity })
    }
    fun LinearLayout.gap(v:Int) {
        if(orientation==LinearLayout.VERTICAL) put(Space(context),1,v) else put(Space(context),v,1)
    }
    fun LinearLayout.rule(color:Int=Line) {
        addView(View(context).apply { setBackgroundColor(color) },LinearLayout.LayoutParams(FULL,max(1,(density*.7f).roundToInt())))
    }
    fun icon(mark:Mark,color:Int=Paper,size:Int=21)=Glyph(context,mark,color,size)
    fun LinearLayout.overline(value:String,tint:Int=Blue) {
        val text=if(context.resources.configuration.fontScale>1.2f) value.replace("   /   "," / ") else value
        put(label(text.uppercase(),11.7f,tint,mono,.123f))
    }
    fun LinearLayout.heading(value:String,size:Int=30) {
        put(label(value,size.toFloat(),Paper,headlineFace,-.04f).apply {
            setLineSpacing(0f,.972f)
            isHeading()
        })
    }
    fun TextView.isHeading() { androidx.core.view.ViewCompat.setAccessibilityHeading(this,true) }
    fun invoke(request:Intent) {
        try { context.startActivity(request) }
        catch (_:ActivityNotFoundException) {
            Toast.makeText(context,"No app on this device can open this link.",Toast.LENGTH_LONG).show()
        }
    }
}
