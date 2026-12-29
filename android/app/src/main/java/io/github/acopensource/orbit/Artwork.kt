package io.github.acopensource.orbit

import android.animation.ValueAnimator
import android.graphics.*
import android.graphics.drawable.BitmapDrawable
import android.view.View
import android.view.animation.PathInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.TextView
import androidx.core.animation.doOnEnd
import androidx.core.view.doOnPreDraw
import kotlin.math.*

internal class Artwork private constructor(private val pane:FrameLayout,private val previous:Page,
    private val page:Page,private val title:String?,private val images:List<String>,
    private val forward:Boolean,private val done:()->Unit) {
    private val prior=previous.view
    private val target=page.view
    private var animator:ValueAnimator?=null
    private var stopped=false
    private val subjects=mutableListOf<Move>()
    private val base=IntArray(2)
    private var progress=0f
    private val overlay=object:View(pane.context) {
        override fun onDraw(canvas:Canvas) {
            for(subject in subjects) subject.draw(canvas,progress)
        }
    }

    private fun geometry(v:View):Matrix? {
        val transform=Matrix()
        var current=v
        while(current!==pane) {
            val parent=current.parent as? View ?: return null
            transform.postConcat(current.matrix)
            transform.postTranslate((current.left-parent.scrollX).toFloat(),(current.top-parent.scrollY).toFloat())
            current=parent
        }
        return transform
    }

    private fun clip(v:View):RectF? {
        val visible=Rect()
        if(!v.getGlobalVisibleRect(visible)) return null
        visible.offset(-base[0],-base[1])
        if(!visible.intersect(pane.paddingLeft,pane.paddingTop,pane.width-pane.paddingRight,pane.height-pane.paddingBottom)) return null
        return RectF(visible)
    }

    private abstract class Move(val before:View,val after:View) {
        abstract fun draw(canvas:Canvas,t:Float)
        fun reveal(show:Boolean) {
            val visibility=if(show) View.VISIBLE else View.INVISIBLE
            before.visibility=visibility
            after.visibility=visibility
        }
    }

    private class Pose(val corners:FloatArray,val clip:RectF,val alpha:Float)

    private fun pose(image:ImageView):Pose? {
        val visible=clip(image) ?: return null
        val transform=geometry(image) ?: return null
        val src=image.drawable ?: return null
        val box=RectF(src.bounds)
        if(box.isEmpty) return null
        image.imageMatrix.mapRect(box)
        box.offset(image.paddingLeft.toFloat(),image.paddingTop.toFloat())
        val corners=floatArrayOf(box.left,box.top,box.right,box.top,box.right,box.bottom,box.left,box.bottom)
        transform.mapPoints(corners)
        return Pose(corners,visible,image.alpha)
    }

    private fun picture(key:String) {
        val from=previous.images[key] ?: return
        val to=page.images[key] ?: return
        val bitmap=(from.drawable as? BitmapDrawable)?.bitmap ?: return
        val a=pose(from) ?: return
        if(to.drawable==null) to.setImageBitmap(bitmap)
        val b=pose(to) ?: return
        val w=bitmap.width.toFloat()
        val h=bitmap.height.toFloat()
        subjects+=object:Move(from,to) {
            private val paint=Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
            private val map=Matrix()
            private val src=floatArrayOf(0f,0f,w,0f,w,h,0f,h)
            private val dst=FloatArray(8)
            private val bounds=RectF()
            override fun draw(canvas:Canvas,t:Float) {
                val depth=4f*t*(1f-t)
                for(i in dst.indices) dst[i]=mix(a.corners[i],b.corners[i],t)
                val cx=(dst[0]+dst[4])*.5f
                val cy=(dst[1]+dst[5])*.5f
                for(i in 0..6 step 2) {
                    dst[i]+=(dst[i]-cx)*.048f*depth
                    dst[i+1]+=(dst[i+1]-cy)*.048f*depth
                }
                if(!map.setPolyToPoly(src,0,dst,0,4)) return
                bounds.set(mix(a.clip.left,b.clip.left,t),mix(a.clip.top,b.clip.top,t),
                    mix(a.clip.right,b.clip.right,t),mix(a.clip.bottom,b.clip.bottom,t))
                bounds.inset(-depth*pane.width*.066f,-depth*pane.height*.066f)
                paint.alpha=(255f*mix(a.alpha,b.alpha,t)).roundToInt()
                val n=canvas.save()
                canvas.clipRect(bounds)
                canvas.drawBitmap(bitmap,map,paint)
                canvas.restoreToCount(n)
            }
        }
    }

    private fun text(key:String) {
        val from=previous.titles[key] ?: return
        val to=page.titles[key] ?: return
        if(clip(from)==null || clip(to)==null) return
        val a=geometry(from) ?: return
        val b=geometry(to) ?: return
        val first=from.layout ?: return
        val last=to.layout ?: return
        val xyz=floatArrayOf(0f,0f,from.textSize,0f)
        val uvw=floatArrayOf(0f,0f,to.textSize,0f)
        a.mapPoints(xyz)
        b.mapPoints(uvw)
        subjects+=object:Move(from,to) {
            override fun draw(canvas:Canvas,t:Float) {
                val x=mix(xyz[0],uvw[0],t)
                val y=mix(xyz[1],uvw[1],t)
                val size=mix(xyz[2]-xyz[0],uvw[2]-uvw[0],t)
                val cross=smooth(.39f,.61f,t)
                fun lettering(v:TextView,layout:android.text.Layout,alpha:Float) {
                    val opacity=(alpha*255f*v.alpha).roundToInt()
                    if(opacity<=0) return
                    val n=if(opacity==255) canvas.save() else canvas.saveLayerAlpha(null,opacity)
                    canvas.translate(x,y)
                    canvas.scale(size/v.textSize,size/v.textSize)
                    layout.paint.color=v.currentTextColor
                    layout.draw(canvas)
                    canvas.restoreToCount(n)
                }
                lettering(from,first,1f-cross)
                lettering(to,last,cross)
            }
        }
    }

    fun start() {
        target.alpha=0f
        target.doOnPreDraw {
            if(stopped) return@doOnPreDraw
            pane.getLocationInWindow(base)
            images.sortedBy { key ->
                val source=previous.images[key]?.z ?: 0f
                val end=page.images[key]?.z ?: 0f
                if(forward) end else source
            }.forEach(::picture)
            title?.let(::text)
            if(subjects.isNotEmpty()) {
                overlay.layout(0,0,pane.width,pane.height)
                pane.overlay.add(overlay)
                for(subject in subjects) subject.reveal(false)
            }
            animator=ValueAnimator.ofFloat(0f,1f).apply {
                duration=if(subjects.isEmpty()) 382L else 563L
                interpolator=PathInterpolator(.31f,.08f,.15f,1f)
                addUpdateListener { tick ->
                    val t=tick.animatedValue as Float
                    progress=t
                    prior.alpha=1f-smooth(0f,.47f,t)
                    target.alpha=smooth(.36f,.963f,t)
                    prior.translationY=prior.height*t*if(forward) -.066f else .052f
                    target.translationY=target.height*(1f-t)*if(forward) .052f else -.066f
                    overlay.invalidate()
                }
                doOnEnd {
                    this@Artwork.animator=null
                    finish()
                }
            }
            animator?.start()
        }
    }

    fun finish() {
        if(stopped) return
        stopped=true
        animator?.cancel()
        pane.overlay.remove(overlay)
        for(subject in subjects) subject.reveal(true)
        target.alpha=1f
        target.translationY=0f
        pane.removeView(prior)
        done()
    }

    companion object {
        fun match(pane:FrameLayout,previous:Page,page:Page,forward:Boolean,done:()->Unit):Artwork? {
            val detail=if(forward) page else previous
            val title=detail.headline?.takeIf { it in previous.titles && it in page.titles }
            val images=if(detail.kind=="project") detail.images.keys.toList()
                else listOfNotNull(detail.focus)
            if(title==null && images.none { previous.images[it]?.drawable!=null }) return null
            return Artwork(pane,previous,page,title,images,forward,done)
        }
    }
}
