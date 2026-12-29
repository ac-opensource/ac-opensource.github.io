package io.github.acopensource.orbit

import android.content.Context
import android.graphics.*
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.view.*
import android.widget.*
import kotlin.math.*

private class Print(context:Context):ImageView(context) {
    private val edge=Paint(Paint.ANTI_ALIAS_FLAG)
    private val bevel=RectF()
    private val clip=Path()
    private val unit=resources.displayMetrics.density
    private var radius=0f
    private val cutout get()=(drawable as? BitmapDrawable)?.bitmap?.hasAlpha()==true

    init {
        scaleType=ScaleType.FIT_CENTER
        cameraDistance=unit*1610f
        outlineProvider=object:ViewOutlineProvider() {
            override fun getOutline(view:View,outline:Outline) {
                if(drawable==null || cutout) outline.setEmpty()
                else outline.setRoundRect(0,0,width,height,radius)
            }
        }
        elevation=unit*12f
    }

    override fun onSizeChanged(w:Int,h:Int,oldw:Int,oldh:Int) {
        radius=min(w,h)*.041f
        bevel.set(.32f*unit,.32f*unit,w-.32f*unit,h-.32f*unit)
        clip.rewind()
        clip.addRoundRect(bevel,radius,radius,Path.Direction.CW)
        edge.style=Paint.Style.STROKE
        edge.strokeWidth=.83f*unit
        edge.shader=LinearGradient(0f,0f,w.toFloat(),h*.98f,intArrayOf(
            0xc5fff3dc.toInt(),0x1cffe2cf,0x1d090b12,0xa57e8798.toInt()),null,Shader.TileMode.CLAMP)
        invalidateOutline()
    }

    override fun setImageDrawable(drawable:Drawable?) {
        super.setImageDrawable(drawable)
        invalidateOutline()
    }

    override fun onDraw(canvas:Canvas) {
        if(drawable==null) return
        if(cutout) return super.onDraw(canvas)
        val n=canvas.save()
        canvas.clipPath(clip)
        super.onDraw(canvas)
        canvas.restoreToCount(n)
        canvas.drawRoundRect(bevel,radius,radius,edge)
    }
}

internal fun Page.artwork(list:LinearLayout,p:Project,detail:Boolean=false) {
    val count=p.images.size
    if(count==0) return
    val room=width-left-right
    val viewer=detail || kind=="post"
    val ratio=p.aspects.firstOrNull() ?: .54f
    val paired=count>1
    val landscape=ratio>1f
    val broad=count==2 && landscape
    if(paired && detail && motion) return showcase(list,p)
    val span=when {
        broad -> .77f
        landscape -> .968f
        count==3 -> if(detail) .394f else .419f
        count==2 -> .507f
        else -> .79f
    }
    val maxHeight=when {
        short -> if(detail) 245 else 221
        detail -> 366
        p.group=="Archive" -> 228
        else -> 291
    }
    val h=min(maxHeight,(room*span/ratio).roundToInt())
    val extra=if(broad) (h*.37f).toInt() else 0
    val stage=FrameLayout(context)
    stage.clipChildren=false
    stage.clipToPadding=false
    list.clipChildren=false
    list.put(stage,FULL,h+extra+42)
    scroll.opening(stage,0,if(detail) .52f else .78f)
    for(i in p.images.indices.reversed()) {
        val art=Print(context)
        val front=i==0
        val sign=when {
            count==2 -> if(front) -1f else 1f
            front -> 0f
            i==1 -> -1f
            else -> 1f
        }
        val aspect=p.aspects.getOrNull(i) ?: ratio
        val w=min(room*span,h*aspect).roundToInt()
        val slotHeight=min(h,(w/aspect).roundToInt())
        val inset=when {
            broad -> .102f
            count==2 -> .207f
            detail -> .317f
            else -> .284f
        }
        val offset=sign*dp(room)*inset
        val stack=if(broad) sign*dp(extra)*-.48f else 0f
        val near=if(front) 1f else if(broad) .94f else if(detail) .884f else .83f
        val shade=if(front) 1f else if(detail) .94f else .817f
        val yaw=if(broad) -4.5f else if(detail) -7f else -19f
        fun place(t:Float,incoming:Float,outgoing:Float) {
            val edge=smooth(.11f,1.115f,abs(t))
            val spread=1f-.42f*edge
            val roll=if(paired) 1.3f else 2.55f
            val recede=if(front) .156f else .252f
            val zoom=near*(1f-recede*edge+.085f*max(-t,0f))
            art.translationX=offset*spread+t*dp(if(front) 16 else -28)
            art.translationY=stack+(if(front) -1f else 1f)*dp(28)*t+dp(30)*(incoming-outgoing)
            art.scaleX=zoom
            art.scaleY=zoom
            art.rotationY=sign*yaw+t*(if(front) -12.4f else 16.7f)
            art.rotationX=-t*12.6f
            art.rotation=sign*(if(broad) 1.75f else 1.1f)+t*roll
        }
        art.alpha=shade
        val alt=if(viewer) p.imageLabel(i) else ""
        picture(art,p.images[i],alt,if(detail) 1010 else if(landscape) 748 else 502)
        if(viewer) art.action(alt) { open("gallery/${p.title}/$i") }
        else art.importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO
        art.translationZ=dp(if(front) 9 else 0).toFloat()
        stage.addView(art,FrameLayout.LayoutParams(dp(w),dp(slotHeight),Gravity.CENTER))
        place(0f,0f,0f)
        scroll.layer(art,::place)
    }
}

private fun Page.showcase(list:LinearLayout,p:Project) {
    val count=p.images.size
    val room=width-left-right
    val ratio=p.aspects.first()
    val landscape=ratio>1f
    val maxH=(height*if(short) .56f else .44f).roundToInt().coerceIn(151,502)
    val h=min(maxH,(room*(if(landscape) .936f else .615f)/ratio).roundToInt())
    val span=if(landscape) h+138 else h+59
    val travel=(height*(if(short) .325f else .304f)).roundToInt().coerceIn(129,314)*(count-1)
    val mount=FrameLayout(context)
    val track=FrameLayout(context)
    mount.clipChildren=false
    track.clipChildren=false
    list.clipChildren=false
    list.put(mount,FULL,span+travel)
    mount.addView(track,FrameLayout.LayoutParams(FULL,dp(span)))
    val frames=p.images.mapIndexed { i,src ->
        val art=Print(context)
        val alt=p.imageLabel(i)
        val w=min(room,(h*p.aspects[i]).roundToInt())
        art.action(alt) { open("gallery/${p.title}/$i") }
        picture(art,src,alt,1120)
        track.addView(art,FrameLayout.LayoutParams(dp(w),dp(h),Gravity.CENTER))
        art
    }
    fun frame(position:Float,angle:Float) {
        val index=min(position.toInt(),count-2)
        val amount=(position-index).unit()
        val turn=index+smooth(.046f,.954f,amount)
        featured=turn.roundToInt()
        for(i in frames.indices) {
            val item=frames[i]
            val bearing=(turn-i)*2.0943952f
            val side=sin(bearing)
            val light=(cos(bearing)+1f)*.5f
            val close=smooth(.23f,.992f,light)
            val scale=if(landscape) .76f+.24f*close else .55f+.45f*light
            item.translationZ=density*(3+36*light)
            item.translationX=if(landscape) side*dp(room)*.078f else side*(.413f-.146f*close)*dp(room)
            item.translationY=if(landscape) side*dp(75) else (1f-light)*dp(22)+angle*(1f-2f*light)*dp(17)
            item.scaleX=scale
            item.scaleY=scale
            item.rotationY=if(landscape) -6f*side else -side*(19f+9f*(1f-close))-7f*angle*close
            item.rotationX=if(landscape) 17f*side else -8f*angle
            item.rotation=if(landscape) 0f else side*1.7f
            item.alpha=.53f+.47f*close
        }
    }
    frame(0f,0f)
    scroll.layer(mount) { _,_,_ ->
        val mid=scroll.inset+(scroll.height-scroll.inset-track.height)*.444f
        val drift=mid-scroll.offset(mount)
        val hold=drift.coerceIn(0f,dp(travel).toFloat())
        track.translationY=hold
        val tilt=((hold-drift)*2/scroll.height).coerceIn(-1f,1f)
        frame((count-1)*hold/dp(travel),tilt)
    }
    scroll.opening(track,0,.60f)
}
