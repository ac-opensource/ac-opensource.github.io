package io.github.acopensource.orbit

import android.content.*
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.text.SpannableString
import android.text.Spanned
import android.text.style.URLSpan
import android.view.*
import android.widget.*
import androidx.core.view.doOnLayout
import androidx.viewpager.widget.PagerAdapter
import androidx.viewpager.widget.ViewPager
import kotlin.math.*

internal const val EMAIL="aarconcepcion@gmail.com"

internal fun Page.project() {
    val p=catalog.projects.first { it.title==key }
    focus=p.images.firstOrNull()
    content.apply {
        overline(p.domain,tint)
        gap(12)
        chapter(p.title,if(short) 33 else 40,opening=true)
        if(p.images.isNotEmpty()) {
            gap(18)
            artwork(this,p,true)
            if(p.images.size>1) {
                val full=label("Open gallery",15.5f,tint,mediumFace,.009f)
                full.gravity=Gravity.CENTER
                full.action { open("gallery/${p.title}/$featured") }
                put(full,FULL,49)
            }
        }
        if(p.images.isEmpty()) gap(35) else sky(48,.6f)
        p.paragraphs.forEachIndexed { index,paragraph ->
            if(index>0) gap(22)
            copy(paragraph,if(index==0) Paper else Pale,if(index==0) 19.5f else 17f)
        }
        if(p.links.isNotEmpty()) sky(96,.98f)
        p.links.sortedByDescending { it.url.startsWith("$SITE/blog/") }.forEach { link ->
            val post=catalog.posts.find { link.url=="$SITE/blog/${it.slug}.html" }
            if(post==null) external(link.label,link.url,tint)
            else entry("Read case study",post.duration,color=tint) { open("post/${post.slug}") }
        }
    }
}

internal fun Post.published()=LocalDate.parse(date).format(DateTimeFormatter.ofPattern("dd MMM yyyy",Locale.ENGLISH))

private fun Page.articleText(block:Block):CharSequence {
    if(block.links.isEmpty()) return block.text
    val value=SpannableString(block.text)
    var next=0
    for(link in block.links) {
        val start=block.text.indexOf(link.label,next)
        if(start<0) continue
        next=start+link.label.length
        val source=object:URLSpan(link.url) {
            override fun onClick(widget:View) {
                invoke(Intent(Intent.ACTION_VIEW,Uri.parse(url)))
            }
        }
        value.setSpan(source,start,next,Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
    }
    return value
}

internal fun Page.article() {
    val post=catalog.posts.first { it.slug==key }
    val product=catalog.projects.firstOrNull { p -> p.images.isNotEmpty() && p.links.any { it.url=="$SITE/blog/$key.html" } }
    val bookmarks=prefs.getStringSet("bookmarks",emptySet()).orEmpty().toMutableSet()
    lateinit var button:Glyph
    fun refresh() {
        val saved=key in bookmarks
        button.mark=if(saved) Mark.Saved else Mark.Save
        (button.parent as View).contentDescription=if(saved) "Remove bookmark" else "Save article"
        button.invalidate()
    }
    button=actionButton(Mark.Save,"Save article",tint) {
        if(!bookmarks.add(key)) bookmarks.remove(key)
        prefs.edit().putStringSet("bookmarks",bookmarks.toSet()).apply()
        if(motion) {
            button.scaleX=.76f
            button.scaleY=.76f
            button.animate().scaleX(1f).scaleY(1f).setInterpolator(android.view.animation.PathInterpolator(.21f,.74f,.15f,1f)).setDuration(265L).start()
        }
        refresh()
    }
    refresh()
    content.apply {
        overline("${post.published()}     ${post.duration}",tint)
        gap(15)
        chapter(post.title,if(short || this@article.width<366) 34 else 39,opening=true)
        gap(20)
        copy(post.summary,Paper,18.5f)
        if(product!=null) {
            gap(23)
            artwork(this,product)
        }
        var imageIndex=0
        post.blocks.forEach { block ->
            when {
                block.type=="heading" -> sky(if(block===post.blocks.first() && product!=null) 48 else (this@article.height*.173f).roundToInt().coerceIn(88,187),.96f)
                block.isArt -> gap(38)
                block.type=="quote" -> sky(72)
                else -> gap(22)
            }
            when(block.type) {
                "heading" -> chapter(block.text,29)
                "image","figure" -> {
                    val position=imageIndex++
                    if(block.aspect>0f) {
                        val image=object:ImageView(context) {
                            override fun onMeasure(widthMeasureSpec:Int,heightMeasureSpec:Int) {
                                val h=(MeasureSpec.getSize(widthMeasureSpec)/block.aspect).roundToInt()
                                    .coerceIn(dp(145),dp(460))
                                super.onMeasure(widthMeasureSpec,
                                    MeasureSpec.makeMeasureSpec(resolveSize(h,heightMeasureSpec),MeasureSpec.EXACTLY))
                            }
                        }
                        image.scaleType=ImageView.ScaleType.FIT_CENTER
                        image.action { open("figure/${post.slug}/$position") }
                        picture(image,block.text,block.alt.ifEmpty { "Article image ${position+1}" },1050)
                        put(image)
                        scroll.layer(image) { t,enter,exit ->
                            val s=1f-.082f*smooth(.12f,1.03f,abs(t))
                            image.scaleX=s
                            image.scaleY=s
                            image.translationY=dp(18)*(enter-exit)
                        }
                        gap(17)
                    } else copy(block.alt.ifEmpty { "Image unavailable" },Soft)
                }
                "quote" -> {
                    val quote=column()
                    quote.pad(14,0)
                    quote.copy(articleText(block),tint,23f)
                    put(quote)
                    lift(quote,1.2f)
                    sky(49)
                }
                "code" -> {
                    val code=HorizontalScrollView(context)
                    code.isHorizontalFadingEdgeEnabled=true
                    code.setFadingEdgeLength(dp(17))
                    code.isHorizontalScrollBarEnabled=true
                    code.addView(label(block.text,14f,tint,Typeface.MONOSPACE).apply {
                        setLineSpacing(4*density,1f)
                        pad(16)
                        setTextIsSelectable(true)
                    })
                    put(code)
                }
                "bullet" -> {
                    val line=row()
                    line.put(label("•",18f,tint),22,FIT,gravity=Gravity.TOP)
                    val copy=column()
                    copy.copy(articleText(block))
                    line.put(copy,0,FIT,1f)
                    put(line)
                }
                else -> copy(articleText(block))
            }
        }
        sky(145)
        external("Open original article","$SITE/blog/${post.slug}.html",tint)
    }
}

internal fun Page.about() {
    val album=catalog.posts.find { post -> post.blocks.any { it.type=="image" } }
    content.apply {
        chapter("Andrew\nConcepcion",if(short) 40 else if(this@about.width<355) 46 else 54)
        gap(25)
        copy(catalog.professional,Paper,18.5f)
        sky(144)
        chapter("Outside work",35)
        gap(18)
        copy(catalog.personal)
        if(album!=null) {
            sky(86)
            filmstrip(album)
            gap(18)
            entry("Photography",album.title,color=tint) { open("post/${album.slug}") }
        }
        sky(66)
        entry("Skills & experience",color=tint) { open("Resume") }
        entry("Get in touch",color=tint) { open("Contact") }
    }
}

private fun Page.filmstrip(album:Post) {
    val edge=!wide && width<706
    val frame=if(edge) width else width-left-right
    val tall=if(short) 183 else (frame*.75f).roundToInt().coerceIn(191,442)
    val reserve=if(motion) (height*.86f).roundToInt().coerceIn(287,824) else 0
    val roll=row()
    val notes=FrameLayout(context)
    notes.importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
    val captions=mutableListOf<TextView>()
    val narrow=mutableListOf<Int>()
    var manual=state.getBoolean("filmControl")
    val strip=object:HorizontalScrollView(context) {
        private val slop=ViewConfiguration.get(context).scaledTouchSlop
        private var originX=0f
        private var originY=0f
        private var across=false
        private var flung=false
        override fun onMeasure(widthMeasureSpec:Int,heightMeasureSpec:Int) {
            val w=MeasureSpec.getSize(widthMeasureSpec)
            if(w>0) for(i in 0 until roll.childCount) roll.getChildAt(i).layoutParams.width=w
            super.onMeasure(widthMeasureSpec,heightMeasureSpec)
        }
        private fun settle(speed:Int) {
            if(width<=0) return
            val drift=if(abs(speed)>dp(290)) speed.sign*.36f else 0f
            val page=(scrollX.toFloat()/width+drift).roundToInt().coerceIn(0,roll.childCount-1)
            if(motion) smoothScrollTo(page*width,0) else scrollTo(page*width,0)
        }
        override fun fling(velocityX:Int) {
            flung=true
            settle(velocityX)
        }
        override fun dispatchTouchEvent(event:MotionEvent):Boolean {
            when(event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    originX=event.x
                    originY=event.y
                    across=false
                    flung=false
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx=abs(event.x-originX)
                    if(!across && dx>slop && dx>abs(event.y-originY)) {
                        across=true
                        manual=true
                        state.putBoolean("filmControl",true)
                    }
                }
            }
            val consumed=super.dispatchTouchEvent(event)
            if(across && !flung && event.actionMasked==MotionEvent.ACTION_UP) settle(0)
            return consumed
        }
    }
    strip.isHorizontalScrollBarEnabled=false
    strip.overScrollMode=View.OVER_SCROLL_NEVER
    strip.isSmoothScrollingEnabled=motion
    album.blocks.filter { it.isArt }.forEachIndexed { i,block ->
        if(block.type!="image" || block.aspect<=0f) return@forEachIndexed
        val photo=ImageView(context)
        photo.scaleType=ImageView.ScaleType.FIT_CENTER
        photo.action { open("figure/${album.slug}/$i") }
        val alt=block.alt.ifEmpty { "Film photography, photograph ${i+1}" }
        picture(photo,block.text,alt,1400)
        roll.put(photo,frame,tall)
        val note=label(alt,14.5f,Pale,body,.003f)
        note.setLineSpacing(3*density,1f)
        note.pad(if(edge) left else 0,15,if(edge) right else 0,0)
        if(block.aspect<frame.toFloat()/tall*.9f) narrow.add(captions.size)
        captions.add(note)
        notes.addView(note,FrameLayout.LayoutParams(FULL,FIT))
    }
    if(roll.childCount==0) return
    val scene=column().apply { clipChildren=false }
    val reel=column().apply { clipChildren=false }
    val matte=View(context).apply {
        background=GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
            intArrayOf(0,Color.BLACK,Color.BLACK,Color.BLACK,Color.BLACK,Color.BLACK,0))
    }
    val film=FrameLayout(context).apply {
        clipChildren=false
        addView(matte,FrameLayout.LayoutParams(FULL,dp(tall)*3/2,Gravity.CENTER))
        addView(strip)
    }
    strip.addView(roll)
    reel.put(film,FULL,tall)
    reel.put(notes)
    scene.put(reel)
    if(reserve>0) scene.gap(reserve)
    content.put(scene)
    if(edge) (scene.layoutParams as LinearLayout.LayoutParams).setMargins(-dp(left),0,-dp(right),0)
    fun project(x:Int) {
        val at=x.toFloat()/strip.width.coerceAtLeast(1)
        state.putFloat("photograph",at)
        matte.alpha=narrow.maxOfOrNull { 1f-smooth(.03f,.81f,abs(it-at)) } ?: 0f
        for(i in captions.indices) {
            val offset=(i-at).coerceIn(-1f,1f)
            val fade=smooth(.086f,.97f,abs(offset))
            val caption=captions[i]
            caption.alpha=if(motion) 1f-smooth(.094f,.51f,abs(offset)) else if(i==at.roundToInt()) 1f else 0f
            if(motion) {
                caption.translationX=dp(38)*offset
                val photo=roll.getChildAt(i)
                photo.alpha=1f-.89f*fade
                photo.scaleX=1f-.103f*fade
                photo.scaleY=photo.scaleX
            }
        }
    }
    strip.doOnLayout {
        val selected=focus?.let(images::get)
        if(selected!=null) {
            manual=true
            state.putBoolean("filmControl",true)
        }
        val target=selected?.left ?: (state.getFloat("photograph")*strip.width).roundToInt()
        strip.scrollTo(target,0)
        project(strip.scrollX)
        strip.setOnScrollChangeListener { _,next,_,_,_ -> project(next) }
    }
    scroll.opening(reel,dp(59),.48f)
    scroll.layer(scene) { _,_,_ ->
        val center=scroll.inset+(scroll.height-scroll.inset-reel.height).coerceAtLeast(0)*.423f
        val y=(center-scroll.offset(scene)).coerceIn(0f,dp(reserve).toFloat())
        reel.translationY=y
        if(!manual && reserve>0 && roll.childCount>1 && strip.width>0) {
            val at=y/dp(reserve)*(roll.childCount-1)
            val page=at.toInt()
            val value=page+smooth(.106f,.894f,at-page)
            strip.scrollTo((value*strip.width).roundToInt(),0)
        }
    }
}

internal fun Page.resume() {
    val intro=catalog.summary.substringBefore(". ","")
    content.apply {
        overline("Experience   /   ${catalog.roles.size} roles",tint)
        gap(21)
        if(intro.isNotEmpty()) {
            copy("$intro.",Paper,20f)
            gap(18)
        }
        copy(catalog.summary.substringAfter(". "))
        gap(12)
        external("View résumé PDF","$SITE/resume_concepcion_andrew.pdf",tint)
        catalog.roles.forEachIndexed { i,job ->
            sky(if(i==0) 127 else 82,if(i==0) .96f else .79f)
            position(job)
        }
        sky(151,.98f)
        chapter("Skills",42)
        catalog.skills.forEach { skill ->
            gap(44)
            overline(skill.label,tint)
            gap(14)
            copy(skill.items.joinToString("   ·   "))
        }
    }
}

private fun Page.position(job:Job) {
    var expanded=state.getBoolean(job.company)
    val banner=column()
    banner.overline(job.dates.replace(" - ","   –   "),tint)
    banner.gap(9)
    val company=row()
    val name=label(job.company,32f,Paper,headlineFace,-.042f)
    name.setLineSpacing(0f,.97f)
    name.isHeading()
    company.put(name,0,FIT,1f)
    company.gap(9)
    val expand=icon(Mark.Plus,tint,23)
    company.put(expand,32,39)
    banner.put(company)
    banner.gap(9)
    banner.put(label(job.title,16.5f,Pale,body,-.012f))
    val details=column()
    var animation:android.animation.ValueAnimator?=null
    fun update() {
        if(expanded && details.childCount==0) job.bullets.forEach { line ->
            details.gap(21)
            details.copy(line)
        }
        expand.mark=if(expanded) Mark.Minus else Mark.Plus
        expand.invalidate()
        banner.contentDescription="${job.company}, ${job.title}, ${job.dates}, ${if(expanded) "collapse" else "expand"}"
    }
    update()
    details.visibility=if(expanded) View.VISIBLE else View.GONE
    banner.action {
        animation?.cancel()
        expanded=!expanded
        state.putBoolean(job.company,expanded)
        update()
        if(!motion) {
            details.visibility=if(expanded) View.VISIBLE else View.GONE
        } else {
            val begin=if(details.visibility==View.VISIBLE) details.height else 0
            details.visibility=View.VISIBLE
            details.measure(View.MeasureSpec.makeMeasureSpec(banner.width,View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(0,View.MeasureSpec.UNSPECIFIED))
            val span=details.measuredHeight.coerceAtLeast(1)
            val end=if(expanded) span else 0
            val origin=scroll.scrollY
            val follow=if(expanded) max(0,scroll.offset(banner)-scroll.inset-dp(39)) else 0
            val gesture=scroll.gesture
            animation=android.animation.ValueAnimator.ofFloat(0f,1f).apply {
                duration=if(expanded) 568L else 421L
                interpolator=android.view.animation.PathInterpolator(.23f,.68f,.15f,1f)
                addUpdateListener { frame ->
                    val t=frame.animatedValue as Float
                    val visible=mix(begin.toFloat(),end.toFloat(),t).roundToInt()
                    val amount=visible.toFloat()/span
                    details.layoutParams.height=if(t==1f) FIT else visible
                    details.requestLayout()
                    details.alpha=smooth(.029f,.63f,amount)
                    details.translationY=dp(22)*(1f-amount)
                    if(t==1f && !expanded) details.visibility=View.GONE
                    expand.rotation=if(expanded) 90*(1f-t) else -90*(1f-t)
                    if(follow>0 && scroll.gesture==gesture) scroll.scrollTo(0,origin+(follow*t).roundToInt())
                }
                start()
            }
        }
    }
    banner.addOnAttachStateChangeListener(object:View.OnAttachStateChangeListener {
        override fun onViewAttachedToWindow(v:View) {}
        override fun onViewDetachedFromWindow(v:View) { animation?.cancel() }
    })
    content.put(banner)
    content.put(details)
    lift(banner,1.16f)
}

internal fun Page.contact() {
    val dial=RadioScope(context,motion,receiver)
    content.apply {
        gap(14)
        copy("I’m open to conversations about engineering leadership, mobile and backend systems, and reliability.",Paper,20f)
        gap(18)
        put(dial,FULL,if(short) 84 else 128)
        gap(24)
        overline("Email",tint)
        entry(EMAIL,"Compose email",Mark.Mail,tint) {
            invoke(Intent(Intent.ACTION_SENDTO,Uri.parse("mailto:$EMAIL")))
        }
        entry("Copy email address",mark=Mark.Copy,color=tint) {
            context.getSystemService(ClipboardManager::class.java)
                ?.setPrimaryClip(ClipData.newPlainText("Email",EMAIL))
            if(Build.VERSION.SDK_INT<33) Toast.makeText(context,"Email copied",Toast.LENGTH_SHORT).show()
        }
        sky(141)
        overline("Elsewhere",tint)
        gap(9)
        external("LinkedIn","https://www.linkedin.com/in/aarconcepcion",tint)
        external("GitHub","https://github.com/ac-opensource",tint)
        external("Portfolio contact form","$SITE/contact.html",tint)
    }
    scroll.opening(dial,0,.56f)
    scroll.layer(dial) { t,_,_ ->
        dial.translationY=-t*dp(17)
        dial.scaleY=1f-.31f*abs(t)
        dial.scaleX=1f-.078f*abs(t)
    }
}

internal fun Page.gallery() {
    val parent=key.substringBeforeLast('/')
    val heading:String
    val images:List<Pair<String,String>>
    if(kind=="gallery") {
        val project=catalog.projects.first { it.title==parent }
        heading=project.title
        images=project.images.mapIndexed { index,path -> path to project.imageLabel(index) }
    } else {
        val post=catalog.posts.first { it.slug==parent }
        val art=post.blocks.filter { it.isArt }
        heading=when {
            art.first().type=="image" -> "Photography"
            art.size==1 -> "Figure"
            else -> "Figures"
        }
        images=art.mapIndexed { i,b -> b.text to b.alt.ifEmpty { "Article image ${i+1}" } }
    }
    val selected=state.getString("imageSource")
    val start=images.indexOfFirst { it.first==selected }.takeIf { it>=0 }
        ?: state.getInt("image",key.substringAfterLast('/').toInt()).coerceIn(images.indices)
    val matte=View(context).apply { setBackgroundColor(Color.BLACK);alpha=.19f }
    view.addView(matte)
    val frame=column()
    val top=row()
    top.background=android.graphics.drawable.GradientDrawable(android.graphics.drawable.GradientDrawable.Orientation.TOP_BOTTOM,
        intArrayOf(0xca010308.toInt(),0x00000106))
    top.pad(12,5)
    val done=icon(Mark.Close)
    done.action("Close gallery") { back() }
    top.put(done,48,48)
    top.gap(9)
    val title=label(heading,18f,Paper,mediumFace,-.018f,max=2)
    title.gravity=Gravity.CENTER_VERTICAL
    title.setAutoSizeTextTypeUniformWithConfiguration(dp(12),title.textSize.toInt().coerceAtLeast(dp(12)+1),
        1,android.util.TypedValue.COMPLEX_UNIT_PX)
    top.put(title,0,52,1f)
    top.gap(9)
    val count=label("",12f,tint,mono,.07f)
    if(images.size>1) top.put(count,FIT)
    top.gap(8)
    addSpeaker()
    top.put(actionBar,FIT,FIT)
    frame.put(top)
    val gallery=ViewPager(context)
    fun shade(zoom:Float) { matte.alpha=.19f+.81f*smooth(1f,1.58f,zoom) }
    gallery.adapter=object:PagerAdapter() {
        override fun getCount()=images.size
        override fun isViewFromObject(view:View,item:Any)=view===item
        override fun instantiateItem(container:ViewGroup,position:Int):Any {
            val (src,alt)=images[position]
            val image=GalleryImage(context,motion,state.getBundle("frame/$src"))
            image.pad(if(kind=="figure") 0 else 12)
            image.zoomed={ z -> if(position==gallery.currentItem) shade(z) }
            if(position==gallery.currentItem) shade(image.zoom)
            picture(image,src,alt,2200)
            container.addView(image)
            return image
        }
        override fun destroyItem(container:ViewGroup,position:Int,item:Any) {
            val image=item as GalleryImage
            val src=images[position].first
            state.putBundle("frame/$src",image.framing())
            this@gallery.images.remove(src,image)
            container.removeView(image)
        }
    }
    fun select(index:Int) {
        val src=images[index].first
        focus=src
        state.putString("imageSource",src)
        state.putInt("image",index)
        shade((this@gallery.images[src] as? GalleryImage)?.zoom ?: 1f)
        val value=context.getString(R.string.gallery_counter,index+1,images.size)
        count.text=if(context.resources.configuration.fontScale>1.3f) value.replace(" ","") else value
    }
    if(motion) gallery.setPageTransformer(true) { card,offset ->
        val amount=abs(offset).unit()
        card.cameraDistance=1560f*density
        card.rotationY=-offset.coerceIn(-1f,1f)*16f
        card.translationX=-offset*card.width*.155f
        card.scaleX=1f-.19f*amount
        card.scaleY=card.scaleX
        card.alpha=1f-smooth(.2f,1.01f,amount)
    }
    fun follow(position:Float,moving:Boolean) {
        val fraction=position/max(1,images.lastIndex)
        val sweep=position*.638f
        aim(ScrollTrack(.59f,fraction,sweep,moving,Light(V(.20f,.118f,.77f),V(.87f,.17f,.86f))))
    }
    gallery.addOnPageChangeListener(object:ViewPager.SimpleOnPageChangeListener() {
        private var moving=false
        override fun onPageScrollStateChanged(state:Int) { moving=state!=ViewPager.SCROLL_STATE_IDLE }
        override fun onPageScrolled(position:Int,offset:Float,pixels:Int)=follow(position+offset,moving)
        override fun onPageSelected(position:Int)=select(position)
    })
    gallery.setCurrentItem(start,false)
    select(start)
    gallery.doOnLayout { follow(gallery.currentItem.toFloat(),false) }
    frame.put(gallery,FULL,0,1f)
    view.addView(frame)
}
