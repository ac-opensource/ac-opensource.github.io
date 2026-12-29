package io.github.acopensource.orbit

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import kotlin.math.*

internal class MapLabels(context:Context):ViewGroup(context) {
    private val unit=resources.displayMetrics.density
    private val origin=IntArray(2)
    private val face=resources.getFont(R.font.manrope_bold)
    private var frame:MapFrame?=null
    private var held:World?=null
    private var scrollAlpha=1f

    private inner class Destination(val world:World):View(context) {
        val ink=Paint(Paint.ANTI_ALIAS_FLAG).apply {
            typeface=face
            textAlign=Paint.Align.CENTER
            color=Paper
            setShadowLayer(unit*4f,0f,unit,Color.BLACK)
        }
        private val title=world.label
        var centerX=0f
        var centerY=0f
        var radius=0f
        var caption=0f
        var half=0f
        private var baseline=0f

        override fun getAccessibilityClassName()="android.widget.Button"

        fun place(field:Field,body:Marker) {
            centerX=body.x-origin[0]
            centerY=body.y-origin[1]
            radius=body.radius
            val font=field.caption
            if(font!=ink.textSize || half==0f) {
                ink.textSize=font
                half=ink.measureText(title)*.5f+7f*unit
                baseline=-(ink.ascent()+ink.descent())*.5f
            }
            caption=body.caption-origin[1]
            val w=ceil(2f*max(max(half,24f*unit),radius)).toInt()
            val h=ceil(max(48f*unit,caption-centerY+radius+font*.76f)).toInt()
            if(w!=width || h!=height) layout(0,0,w,h)
            translationX=centerX-w*.5f
            translationY=caption+font*.76f-h
        }

        fun distance(x:Float,y:Float):Float {
            val a=x-centerX
            val b=y-centerY
            val size=max(24f*unit,radius+6f*unit)
            if(abs(a)<half && abs(y-caption)<ink.textSize*.95f) return .05f
            val disc=hypot(a,b)/size
            if(world!=World.Work) return disc
            val ring=hypot((a*.945f-b*.327f)/(2.03f*radius),(b*.945f+a*.327f)/(.81f*radius))
            return min(disc,ring)
        }

        override fun onDraw(canvas:Canvas) {
            super.onDraw(canvas)
            ink.color=if(isFocused || world==held) world.tint else Paper
            canvas.drawText(title,width*.5f,height-ink.textSize*.76f+baseline,ink)
        }
    }

    private val bodies=World.entries.map { world ->
        Destination(world).apply {
            isFocusable=true
            isSoundEffectsEnabled=false
            contentDescription="${world.body}, ${world.label}"
            addView(this)
        }
    }

    init { visibility=INVISIBLE }

    fun onSelect(open:(String)->Unit) {
        for(body in bodies) body.setOnClickListener { open(body.world.name) }
    }

    override fun dispatchTouchEvent(ev:MotionEvent)=false

    override fun onMeasure(widthSpec:Int,heightSpec:Int) {
        setMeasuredDimension(MeasureSpec.getSize(widthSpec),MeasureSpec.getSize(heightSpec))
    }

    override fun onLayout(changed:Boolean,l:Int,t:Int,r:Int,b:Int) {
        getLocationInWindow(origin)
        frame?.let { position(it) }
    }

    private fun position(f:MapFrame) {
        for(body in f.markers) bodies[body.world.ordinal].place(f.field,body)
    }

    fun present(value:MapFrame?) {
        frame=value
        if(value==null) {
            visibility=INVISIBLE
            return
        }
        dim(scrollAlpha)
        if(isLaidOut) position(value)
    }

    fun dim(f:Float) {
        scrollAlpha=f
        val opacity=f*(frame?.alpha ?: 0f)
        visibility=if(opacity>0f) VISIBLE else INVISIBLE
        importantForAccessibility=if(opacity<.42f) IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS else IMPORTANT_FOR_ACCESSIBILITY_AUTO
        alpha=opacity
    }

    fun turn(x0:Float,y0:Float,x1:Float,y1:Float):Float {
        val star=bodies[World.Contact.ordinal]
        val u=x0-star.centerX
        val v=y0-star.centerY
        val x=x1-star.centerX
        val y=y1-star.centerY
        val r=min(hypot(u,v),hypot(x,y))
        return atan2(u*y-v*x,u*x+v*y)*smooth(8f*unit,32f*unit,r)
    }

    fun clockwise(world:World):Float {
        val center=bodies[World.Contact.ordinal]
        return if(world==World.Contact || bodies[world.ordinal].centerY<=center.centerY) 1f else -1f
    }

    fun hit(x:Float,y:Float,edge:Int):World? {
        val f=frame ?: return null
        if(!isShown || alpha<.42f || !f.field.wide && y>=edge ||
            x+origin[0] !in f.field.left..f.field.right || y+origin[1]>f.field.bottom) return null
        var match:World?=null
        var best=1f
        for(body in bodies) {
            val distance=body.distance(x,y)
            if(distance<best) {
                best=distance
                match=body.world
            }
        }
        return match
    }

    fun press(world:World?) {
        if(held==world) return
        val last=held
        held=world
        last?.let { bodies[it.ordinal].invalidate() }
        world?.let { bodies[it.ordinal].invalidate() }
    }

    fun select(world:World) {
        bodies[world.ordinal].performClick()
    }
}
