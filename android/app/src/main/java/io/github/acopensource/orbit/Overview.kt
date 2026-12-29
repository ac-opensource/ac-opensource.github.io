package io.github.acopensource.orbit

import android.graphics.Color
import android.text.SpannableString
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.view.Gravity
import android.widget.LinearLayout
import kotlin.math.*

internal fun Page.overview() {
    val home=catalog.home
    val room=width-left-right
    val colors=SpannableString(home.greeting)
    val name=home.greeting.indexOf("Andrew")
    if(name>=0) colors.setSpan(ForegroundColorSpan(tint),name,name+6,Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
    val greeting=label(colors,min(51f,room*.117f),Paper,headlineFace,-.052f)
    greeting.isHeading()
    greeting.setShadowLayer(12*density,0f,density,Color.BLACK)
    greeting.setLineSpacing(0f,.965f)
    val role=label(home.role,if(room<338) 19.5f else 22.4f,Paper,mediumFace,-.025f)
    val start=column()
    if(motion) start.setLayerType(android.view.View.LAYER_TYPE_HARDWARE,null)
    start.put(greeting)
    start.gap(10)
    start.put(role)
    content.put(start)
    scroll.layer(start) { _,_,exit ->
        val f=smooth(0f,1f,scroll.scrollY.toFloat()/dp(header))
        start.pivotX=0f
        start.pivotY=start.height*.41f
        start.scaleX=1f+.034f*f
        start.scaleY=start.scaleX
        start.translationY=dp(3)*f
        start.alpha=1f-.78f*exit
    }
    fun LinearLayout.link(value:String,key:String,color:Int=tint) {
        val text=label(value,17f,color,bold,-.019f)
        text.gravity=Gravity.CENTER_VERTICAL
        text.pad(0,12)
        text.minimumHeight=dp(48)
        text.action(value) { open(key) }
        put(text,FIT,FIT)
        lift(text,.72f)
    }
    with(content) {
        gap(16)
        copy(home.intro,Pale,if(room<307) 16.5f else 17.3f)
        sky(if(wide) 99 else (height*.178f).roundToInt().coerceIn(109,209))
        chapter("About me",35)
        gap(14)
        copy(home.about)
        gap(9)
        link("More about me","About",World.About.tint)
        sky(98)
        chapter("Skills & interests",34)
        gap(14)
        copy(home.skills)
        gap(9)
        link("View résumé","Resume",World.Resume.tint)
        sky(145)
        chapter("Selected work",38)
        gap(14)
        copy(home.work)
        gap(39)
        for((index,title) in home.projects.withIndex()) {
            if(index>0) sky(86)
            projectScene(this,catalog.projects.first { it.title==title })
        }
        gap(18)
        link("All projects","Work")
        sky(143)
        chapter("Selected logs",37)
        gap(29)
        home.highlights.forEachIndexed { i,item ->
            if(i>0) sky(62)
            val post=catalog.posts.first { it.slug==item.route.removePrefix("post/") }
            val story=column()
            story.overline(post.published(),World.Logs.tint)
            story.gap(11)
            val heading=label(item.label,28f,Paper,headlineFace,-.036f)
            story.put(heading)
            story.action(item.label) { open(item.route) }
            put(story)
            lift(story)
        }
        gap(25)
        link("All logs","Logs",World.Logs.tint)
        sky(129)
        chapter("Get in touch",36)
        gap(13)
        copy(home.contact)
        gap(8)
        link("Contact me","Contact",World.Contact.tint)
    }
}
