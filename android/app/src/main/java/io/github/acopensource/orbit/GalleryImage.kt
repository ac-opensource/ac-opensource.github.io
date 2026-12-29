package io.github.acopensource.orbit

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Matrix
import android.graphics.drawable.Drawable
import android.os.Bundle
import android.view.*
import android.view.accessibility.AccessibilityNodeInfo
import android.view.animation.PathInterpolator
import android.widget.ImageView
import androidx.core.os.bundleOf
import kotlin.math.*

internal class GalleryImage(context:Context,private val motion:Boolean,frame:Bundle?):ImageView(context) {
    private val placement=Matrix()
    var zoom=frame?.getFloat("zoom",1f) ?: 1f
        private set
    var zoomed:(Float)->Unit={}
    private var focusX=frame?.getFloat("x",.5f) ?: .5f
    private var focusY=frame?.getFloat("y",.5f) ?: .5f
    private var centerX=focusX
    private var centerY=focusY
    private var lastX=0f
    private var lastY=0f
    private var oldSpan=0f
    private var tapX=Float.NaN
    private var tapY=0f
    private var animation:ValueAnimator?=null
    private val areaW get()=(width-paddingLeft-paddingRight).toFloat()
    private val areaH get()=(height-paddingTop-paddingBottom).toFloat()
    private val gestures=GestureDetector(context,object:GestureDetector.SimpleOnGestureListener() {
        override fun onDown(e:MotionEvent)=true
        override fun onDoubleTap(e:MotionEvent):Boolean {
            tapX=e.x-paddingLeft
            tapY=e.y-paddingTop
            return true
        }
    })

    init {
        scaleType=ScaleType.MATRIX
        isFocusable=true
        isClickable=true
        isSoundEffectsEnabled=false
    }

    override fun setImageDrawable(next:Drawable?) {
        super.setImageDrawable(next)
        if(width>0) align()
    }

    override fun onLayout(changed:Boolean,left:Int,top:Int,right:Int,bottom:Int) {
        super.onLayout(changed,left,top,right,bottom)
        align()
    }

    fun framing()=bundleOf("zoom" to zoom,"x" to focusX,"y" to focusY)

    private fun align(shiftX:Float=0f,shiftY:Float=0f,gesture:Boolean=false) {
        val src=drawable ?: return
        if(areaW<=0f || areaH<=0f || src.intrinsicWidth<=0 || src.intrinsicHeight<=0) return
        val scale=min(areaW/src.intrinsicWidth,areaH/src.intrinsicHeight)*zoom
        val w=scale*src.intrinsicWidth
        val h=scale*src.intrinsicHeight
        val edgeX=.5f*min(1f,areaW/w)
        val edgeY=.5f*min(1f,areaH/h)
        centerX=(if(gesture) centerX-shiftX/w else focusX).coerceIn(edgeX,1f-edgeX)
        centerY=(if(gesture) centerY-shiftY/h else focusY).coerceIn(edgeY,1f-edgeY)
        if(gesture) {
            if(edgeX<.5f || zoom==1f) focusX=centerX
            if(edgeY<.5f || zoom==1f) focusY=centerY
        }
        placement.setScale(scale,scale)
        placement.postTranslate(areaW*.5f-w*centerX,areaH*.5f-h*centerY)
        imageMatrix=placement
    }

    private fun transform(value:Float,x:Float,y:Float,dx:Float,dy:Float) {
        val before=zoom
        zoom=value.coerceIn(1f,4.8f)
        zoomed(zoom)
        val ratio=zoom/before
        align((1f-ratio)*(x-areaW*.5f)+dx,(1f-ratio)*(y-areaH*.5f)+dy,gesture=true)
    }

    private fun toggle(x:Float,y:Float) {
        val value=if(zoom>1.02f) 1f else 2.65f
        animation?.cancel()
        if(!motion) return transform(value,x,y,0f,0f)
        animation=ValueAnimator.ofFloat(zoom,value).apply {
            duration=326L
            interpolator=PathInterpolator(.21f,.78f,.16f,1f)
            addUpdateListener { transform(it.animatedValue as Float,x,y,0f,0f) }
            start()
        }
    }

    override fun performClick():Boolean {
        super.performClick()
        if(tapX.isNaN()) toggle(areaW*.5f,areaH*.5f) else toggle(tapX,tapY)
        tapX=Float.NaN
        return true
    }

    override fun onInitializeAccessibilityNodeInfo(info:AccessibilityNodeInfo) {
        super.onInitializeAccessibilityNodeInfo(info)
        val label=if(zoom>1.02f) "Fit image" else "Zoom in"
        info.addAction(AccessibilityNodeInfo.AccessibilityAction(AccessibilityNodeInfo.ACTION_CLICK,label))
    }

    override fun onTouchEvent(event:MotionEvent):Boolean {
        val type=event.actionMasked
        if(type==MotionEvent.ACTION_DOWN || type==MotionEvent.ACTION_POINTER_DOWN) animation?.cancel()
        gestures.onTouchEvent(event)
        if(!tapX.isNaN()) performClick()
        if(type==MotionEvent.ACTION_CANCEL || type==MotionEvent.ACTION_UP) {
            parent?.requestDisallowInterceptTouchEvent(false)
            oldSpan=0f
            return true
        }
        if(zoom>1.001f || event.pointerCount>1) parent?.requestDisallowInterceptTouchEvent(true)
        var x=event.x
        var y=event.y
        var span=0f
        if(event.pointerCount>=2) {
            val u=event.getX(1)
            val v=event.getY(1)
            span=hypot(x-u,y-v)
            x=(x+u)*.5f
            y=(y+v)*.5f
        }
        if(type==MotionEvent.ACTION_MOVE && animation?.isRunning!=true && (span>0f || zoom>1f)) {
            val factor=if(oldSpan>1f && span>1f) span/oldSpan else 1f
            transform(zoom*factor,lastX-paddingLeft,lastY-paddingTop,x-lastX,y-lastY)
        }
        if(type==MotionEvent.ACTION_POINTER_UP) {
            val keep=if(event.actionIndex==0) 1 else 0
            x=event.getX(keep)
            y=event.getY(keep)
            span=0f
        }
        lastX=x
        lastY=y
        oldSpan=span
        return true
    }

    override fun onDetachedFromWindow() {
        animation?.cancel()
        super.onDetachedFromWindow()
    }
}
