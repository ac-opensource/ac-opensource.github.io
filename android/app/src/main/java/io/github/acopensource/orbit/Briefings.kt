package io.github.acopensource.orbit

import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.*
import android.widget.*
import androidx.viewpager.widget.PagerAdapter
import androidx.viewpager.widget.ViewPager
import kotlin.math.*

internal fun Page.briefings() {
    view.removeView(scroll)
    val entries=catalog.briefings
    val pages=arrayOfNulls<SceneScroll>(entries.size)
    val pager=ViewPager(context)
    val start=state.getInt("brief",0).coerceIn(entries.indices)
    val controls=row()
    val prior=icon(Mark.Back,tint,24)
    val next=icon(Mark.Next,tint,24)
    controls.background=GradientDrawable(GradientDrawable.Orientation.BOTTOM_TOP,
        intArrayOf(0xf5010307.toInt(),0xe5020509.toInt(),0xa0020407.toInt(),0x00020407))
    controls.pad(11,if(short) 14 else 35,11,5)
    val title=label("",18f,Paper,mediumFace,-.026f,1)
    title.gravity=Gravity.CENTER
    title.setAutoSizeTextTypeUniformWithConfiguration(dp(11),dp(18),1,android.util.TypedValue.COMPLEX_UNIT_PX)
    prior.action("Previous role") { pager.setCurrentItem(pager.currentItem-1,motion) }
    next.action("Next role") { pager.setCurrentItem(pager.currentItem+1,motion) }
    controls.put(prior,48,48)
    controls.put(title,0,47,1f)
    controls.put(next,48,48)
    fun show(position:Int) {
        title.text=entries[position].name
        title.contentDescription="${entries[position].name}, ${position+1} of ${entries.size}"
        state.putInt("brief",position)
        prior.visibility=if(position==0) View.INVISIBLE else View.VISIBLE
        next.visibility=if(position==entries.lastIndex) View.INVISIBLE else View.VISIBLE
    }
    var crossing=false
    fun track(index:Int,travel:ScrollTrack) {
        if(!crossing && index==pager.currentItem) {
            aim(travel.copy(travel=travel.travel+index*.87f))
        }
    }
    pager.adapter=object:PagerAdapter() {
        override fun getCount()=entries.size
        override fun isViewFromObject(view:View,item:Any)=view===item
        override fun instantiateItem(container:ViewGroup,position:Int):Any {
            val role=entries[position]
            val page=SceneScroll(context,motion)
            pages[position]=page
            val body=column()
            val sky=if(short || wide) 108 else (height*.323f).toInt().coerceIn(198,373)
            page.inset=dp(58)
            page.hero=dp(sky)
            page.follow={ track(position,it) }
            body.pad(left,0,right,if(short) 104 else 163)
            val crest=Space(context)
            body.put(crest,FULL,sky-58)
            page.opening(crest,lead=page.inset)
            body.overline("${(position+1).toString().padStart(2,'0')}   /   ${role.name}",tint)
            body.gap(17)
            body.chapter(role.title,if(short || width<347) 31 else 37,page)
            body.gap(23)
            body.copy(role.summary,Paper,18.5f,page)
            role.sections.forEach { part ->
                body.sky(110,.93f,page)
                body.overline(part.label,tint)
                body.gap(11)
                body.chapter(part.title,29,page)
                body.gap(19)
                body.copy(part.text,stage=page)
            }
            body.sky(103,.88f,page)
            body.overline("Related work",tint)
            body.gap(13)
            role.links.forEach { link -> body.entry(link.label,color=tint,stage=page) { open(link.route) } }
            page.addView(body)
            val key="brief:${role.name}"
            val reading=state.getBundle(key) ?: Bundle().also {
                it.putInt("offset",state.getInt("row$position"))
                state.putBundle(key,it)
            }
            page.restorePosition(reading,page.inset,track=true)
            container.addView(page)
            return page
        }
        override fun destroyItem(container:ViewGroup,position:Int,item:Any) {
            container.removeView(item as View)
            if(pages[position]===item) pages[position]=null
        }
    }
    if(motion) pager.setPageTransformer(false) { page,pos ->
        val distance=abs(pos).unit()
        page.pivotX=page.width*.5f
        page.pivotY=page.height*.42f
        page.scaleX=1f-.137f*distance
        page.scaleY=page.scaleX
        page.translationX=-page.width*.195f*pos
        page.translationY=-dp(29)*distance
        page.alpha=1f-smooth(.21f,.957f,distance)
    }
    pager.addOnPageChangeListener(object:ViewPager.SimpleOnPageChangeListener() {
        override fun onPageSelected(position:Int) {
            show(position)
            pages[position]?.let { track(position,it.track) }
        }

        override fun onPageScrollStateChanged(value:Int) {
            crossing=value!=ViewPager.SCROLL_STATE_IDLE
            if(!crossing) pages[pager.currentItem]?.update()
        }

        override fun onPageScrolled(position:Int,f:Float,pixels:Int) {
            if(!crossing) return
            val a=pages[position]?.track ?: return
            val b=pages.getOrNull(position+1)?.track ?: a
            val start=position*.87f+a.travel
            val end=(position+1)*.87f+b.travel
            val span=abs(end-start)
            if(span>1.65f) {
                if(f>.5f) aim(b.copy(travel=end))
                else aim(a.copy(travel=start))
            } else {
                val light=Light(a.light.first*(1f-f)+b.light.first*f)
                aim(ScrollTrack(mix(a.fold,b.fold,f),mix(a.fraction,b.fraction,f),mix(start,end,f),true,light))
            }
        }
    })
    view.addView(pager,0)
    view.addView(controls,FrameLayout.LayoutParams(FULL,FIT,Gravity.BOTTOM))
    pager.setCurrentItem(start,false)
    show(start)
}
