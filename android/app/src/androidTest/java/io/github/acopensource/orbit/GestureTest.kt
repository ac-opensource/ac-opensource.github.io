package io.github.acopensource.orbit

import android.graphics.Bitmap
import android.graphics.Matrix
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.*
import android.widget.ImageView
import android.widget.TextView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

@RunWith(AndroidJUnit4::class)
class GestureTest {
    private fun View.tree():Sequence<View> = sequence {
        yield(this@tree)
        if(this@tree is ViewGroup) for(i in 0 until childCount) yieldAll(getChildAt(i).tree())
    }

    private fun View.exposed():Boolean {
        if(!isShown || width<=0 || height<=0 || alpha<.995f) return false
        return (parent as? View)?.exposed() ?: true
    }

    private fun ActivityScenario<MainActivity>.waitUntil(name:String,check:(Sequence<View>)->Boolean) {
        val end=SystemClock.uptimeMillis()+10_000
        var ok=false
        do {
            onActivity { ok=check(it.window.decorView.tree().filter { v -> v.exposed() }) }
            if(ok) return
            SystemClock.sleep(32)
        } while(SystemClock.uptimeMillis()<end)
        fail("Timed out waiting for $name")
    }

    private fun ActivityScenario<MainActivity>.arrive(world:World?=null):OrbitSurface {
        lateinit var scene:OrbitSurface
        var previous:SceneScroll?=null
        fun settled(destination:World?) {
            waitUntil("interactive ${destination?.label ?: "Home"}") { views ->
                val surface=views.filterIsInstance<OrbitSurface>().firstOrNull() ?: return@waitUntil false
                val panel=views.firstOrNull { it.id==R.id.reader } ?: return@waitUntil false
                val goal=surface.input.goal
                if(!surface.holder.surface.isValid || goal.world!=(destination ?: World.Work) ||
                    goal.reading!=(destination!=null) || goal.level!=(if(destination==null) 0 else 1) ||
                    panel.importantForAccessibility!=View.IMPORTANT_FOR_ACCESSIBILITY_AUTO) return@waitUntil false
                previous=panel.tree().filterIsInstance<SceneScroll>().firstOrNull { it!==previous && it.exposed() }
                    ?: return@waitUntil false
                scene=surface
                true
            }
        }
        settled(null)
        if(world!=null) {
            waitUntil("${world.label} tab") { views ->
                views.firstOrNull { it.parent is Home && it.contentDescription==world.label && it.isClickable }
                    ?.performClick()==true
            }
            settled(world)
        }
        return scene
    }

    private fun ActivityScenario<MainActivity>.pinch(view:View,limit:Float=.26f,held:()->Unit={},during:()->Unit) {
        val down=SystemClock.uptimeMillis()
        val props=Array(2){ i -> MotionEvent.PointerProperties().apply { id=i;toolType=MotionEvent.TOOL_TYPE_FINGER } }
        val coords=Array(2){ MotionEvent.PointerCoords().apply { pressure=1f;size=.08f } }
        fun send(action:Int,separation:Float,count:Int=2) {
            onActivity { activity ->
                val offset=IntArray(2)
                view.getLocationInWindow(offset)
                for(i in coords.indices) {
                    coords[i].x=offset[0]+view.width*(.5f+(if(i==0) -1 else 1)*separation)
                    coords[i].y=offset[1]+view.height*(if(view is OrbitSurface) .29f else .42f)
                }
                val event=MotionEvent.obtain(down,SystemClock.uptimeMillis(),action,count,props,coords,
                    0,0,1f,1f,0,0,InputDevice.SOURCE_TOUCHSCREEN,0)
                try { assertTrue("Touch event $action",activity.dispatchTouchEvent(event)) }
                finally { event.recycle() }
            }
        }
        send(MotionEvent.ACTION_DOWN,.09f,1)
        val second=1 shl MotionEvent.ACTION_POINTER_INDEX_SHIFT
        send(MotionEvent.ACTION_POINTER_DOWN or second,.09f)
        repeat(10) {
            SystemClock.sleep(18)
            send(MotionEvent.ACTION_MOVE,.09f+(it+1)*(limit-.09f)/10f)
        }
        held()
        send(MotionEvent.ACTION_POINTER_UP or second,limit)
        onActivity { during() }
        send(MotionEvent.ACTION_UP,limit,1)
    }

    private fun captured(scene:OrbitSurface,solar:Int=0):Boolean {
        val bitmap=Bitmap.createBitmap(64,96,Bitmap.Config.ARGB_8888)
        val finished=CountDownLatch(1)
        var status=-1
        PixelCopy.request(scene,bitmap,{ status=it;finished.countDown() },Handler(Looper.getMainLooper()))
        if(!finished.await(1,TimeUnit.SECONDS) || status!=PixelCopy.SUCCESS) return false
        val pixels=IntArray(64*96)
        bitmap.getPixels(pixels,0,64,0,0,64,96)
        if(solar>0) return pixels.count {
            (it shr 16 and 255)>174 && (it shr 8 and 255)>51 && (it and 255)<166
        } >= solar
        return pixels.count { (it shr 16 and 255)>115 }>80 && pixels.count { (it shr 16 and 255)<40 }>200
    }

    @Test fun planetPinchRendersAndReleasesWithoutOpeningASection() {
        ActivityScenario.launch(MainActivity::class.java).use { page ->
            val scene=page.arrive()
            assumeTrue(scene.input.motion)
            val end=SystemClock.uptimeMillis()+8_000
            while(!captured(scene)) {
                assertTrue("No lit planet frame on the surface",SystemClock.uptimeMillis()<end)
                SystemClock.sleep(50)
            }
            page.pinch(scene) { assertTrue(scene.input.inspect>.55f) }
            page.onActivity {
                assertEquals(0f,scene.input.inspect,0f)
                assertEquals(Journey(World.Work),scene.input.goal)
            }
        }
    }

    @Test fun maximumPinchRevealsTheSunBeyondTheEclipse() {
        ActivityScenario.launch(MainActivity::class.java).use { page ->
            val scene=page.arrive(World.Contact)
            assumeTrue(scene.input.motion)
            val end=SystemClock.uptimeMillis()+10_000
            while(!captured(scene,500)) {
                assertTrue("The eclipse did not appear",SystemClock.uptimeMillis()<end)
                SystemClock.sleep(40)
            }
            page.pinch(scene,limit=.41f,held={
                SystemClock.sleep(980)
                assertTrue("The foreground shadow hid the Sun at full zoom",captured(scene,1200))
            }) {
                assertTrue(scene.input.inspect>1f)
            }
            page.onActivity {
                assertEquals(World.Contact,scene.input.goal.world)
                assertTrue(scene.input.goal.reading)
                assertEquals(1,scene.input.goal.level)
                assertEquals(0f,scene.input.inspect,0f)
            }
        }
    }

    @Test fun articleImagesDecodeAndEveryInlineSourceCanBeTapped() {
        val app=androidx.test.core.app.ApplicationProvider.getApplicationContext<android.content.Context>()
        val data=Catalog.read(app.assets)
        val blocks=data.posts.flatMap { it.blocks }
        val pictures=blocks.filter { it.isArt }
        assertTrue(pictures.count { it.type=="figure" }>=4)
        assertTrue(pictures.count { it.type=="image" }>=3)
        for(art in pictures) {
            assertTrue(art.text,art.aspect>0f)
            assertTrue(art.text,art.alt.isNotBlank())
        }
        val actual=mutableListOf<String>()
        val expected=blocks.flatMap { it.links }.map { it.url }
        assertTrue(expected.size>=7)
        val library=Library(app)
        try {
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                scenario.onActivity { host ->
                    val local=object:android.content.ContextWrapper(host) {
                        override fun startActivity(intent:android.content.Intent) {
                            assertEquals(android.content.Intent.ACTION_VIEW,intent.action)
                            actual.add(intent.dataString!!)
                        }
                    }
                    for(post in data.posts.filter { p -> p.blocks.any { it.links.isNotEmpty() } }) {
                        val page=Page(local,data,library,"post/${post.slug}",android.os.Bundle(),false,
                            World.Logs,{}, {},{false},Receiver()) { }
                        for(view in page.content.tree().filterIsInstance<TextView>()) {
                            val text=view.text as? android.text.Spanned ?: continue
                            val spans=text.getSpans(0,text.length,android.text.style.URLSpan::class.java)
                            if(spans.isEmpty()) continue
                            view.measure(View.MeasureSpec.makeMeasureSpec(host.resources.displayMetrics.widthPixels*3/4,
                                View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(0,View.MeasureSpec.UNSPECIFIED))
                            view.layout(0,0,view.measuredWidth,view.measuredHeight)
                            for(span in spans) {
                                val index=text.getSpanStart(span)+2
                                val line=view.layout.getLineForOffset(index)
                                val x=view.totalPaddingLeft+view.layout.getPrimaryHorizontal(index)
                                val y=view.totalPaddingTop+view.layout.getLineBaseline(line).toFloat()-2
                                val down=SystemClock.uptimeMillis()
                                for(action in listOf(MotionEvent.ACTION_DOWN,MotionEvent.ACTION_UP)) {
                                    val tap=MotionEvent.obtain(down,down+action*60,action,x,y,0)
                                    try { view.dispatchTouchEvent(tap) } finally { tap.recycle() }
                                }
                            }
                        }
                    }
                }
            }
        } finally { library.close() }
        assertEquals(expected,actual)
    }

    @Test fun contactGetsFreshAudioAfterFastUnmuteAndRecreation() {
        val context=androidx.test.core.app.ApplicationProvider.getApplicationContext<android.content.Context>()
        val audio=context.getSystemService(android.media.AudioManager::class.java)!!
        val alerts=context.getSystemService(android.app.NotificationManager::class.java)!!
        assumeTrue(context.getSharedPreferences("orbit",0).getBoolean("sound",true))
        assumeTrue(audio.ringerMode==android.media.AudioManager.RINGER_MODE_NORMAL)
        assumeTrue(audio.getStreamVolume(android.media.AudioManager.STREAM_MUSIC)>0)
        assumeTrue(alerts.currentInterruptionFilter==android.app.NotificationManager.INTERRUPTION_FILTER_ALL)
        ActivityScenario.launch(MainActivity::class.java).use { page ->
            page.arrive(World.Contact)
            fun hear(name:String) {
                val left=FloatArray(128)
                val right=FloatArray(128)
                page.waitUntil(name) { views ->
                    val scope=views.filterIsInstance<RadioScope>().firstOrNull()
                    scope?.receiver?.read(left,right,1f)==true && left.any { kotlin.math.abs(it)>12f }
                }
            }
            hear("initial score")
            repeat(3) {
                page.onActivity { activity ->
                    val reader=activity.findViewById<View>(R.id.reader)
                    val speaker=reader.tree().first { it.contentDescription=="Mute sound" }
                    assertTrue(speaker.performClick())
                    assertTrue(speaker.performClick())
                    assertEquals("Mute sound",speaker.contentDescription)
                }
                SystemClock.sleep(340)
                hear("score after rapid unmute")
            }
            page.recreate()
            hear("score in restored Contact")
        }
    }

    @Test fun cancelledPredictiveBackKeepsSearchStateThenCompletionReturnsHome() {
        ActivityScenario.launch(MainActivity::class.java).use { page ->
            lateinit var reader:View
            lateinit var field:android.widget.EditText
            val scene=page.arrive(World.Work)
            assumeTrue(scene.input.motion)
            page.waitUntil("project index") { views ->
                val panel=views.firstOrNull { it.id==R.id.reader } ?: return@waitUntil false
                val search=views.filterIsInstance<android.widget.EditText>().firstOrNull() ?: return@waitUntil false
                if(panel.importantForAccessibility!=View.IMPORTANT_FOR_ACCESSIBILITY_AUTO) return@waitUntil false
                reader=panel
                field=search
                true
            }
            fun lift() {
                page.onActivity {
                    val back=it.onBackPressedDispatcher
                    back.dispatchOnBackStarted(androidx.activity.BackEventCompat(0f,300f,0f,0))
                    back.dispatchOnBackProgressed(androidx.activity.BackEventCompat(323f,300f,.81f,0))
                }
                page.waitUntil("text clears before release") { reader.alpha<.01f && reader.visibility==View.VISIBLE }
            }
            page.onActivity { field.setText("ocbc") }
            lift()
            page.onActivity { it.onBackPressedDispatcher.dispatchOnBackCancelled() }
            page.waitUntil("filtered projects after cancellation") { views ->
                reader.importantForAccessibility==View.IMPORTANT_FOR_ACCESSIBILITY_AUTO && views.any { it===field } &&
                    views.filterIsInstance<TextView>().any { it.text.toString()=="OCBC Business" }
            }
            page.onActivity { assertEquals("ocbc",field.text.toString()) }
            lift()
            page.onActivity { it.onBackPressedDispatcher.onBackPressed() }
            page.arrive()
            page.waitUntil("summary instead of filtered projects") { views ->
                scene.input.approach<0f && views.none { it is android.widget.EditText } &&
                    views.any { it.contentDescription=="Home" && it.isSelected }
            }
        }
    }

    @Test fun refiningAProjectQueryKeepsTheSameVisibleResultAndRestoresTheCursor() {
        ActivityScenario.launch(MainActivity::class.java).use { page ->
            page.arrive(World.Work)
            val query="ITVX playback"
            page.onActivity { activity ->
                val panel=activity.findViewById<View>(R.id.reader)
                val field=panel.tree().filterIsInstance<android.widget.EditText>().single()
                fun match()=panel.tree().filterIsInstance<TextView>().single { it!==field && it.text.toString()=="ITVX" }
                field.setText("ITV")
                val first=match()
                for(letter in query.drop(3)) {
                    field.append(letter.toString())
                    assertSame("Unchanged result was replaced",first,match())
                }
                field.setText("Six Nations")
                assertSame(first,match())
                field.setText("unknown result xyz")
                assertTrue(panel.tree().filterIsInstance<TextView>().any { it.text=="No matches" })
                assertFalse(first.isAttachedToWindow)
                field.setText(query)
                assertTrue(match().isAttachedToWindow)
            }
            page.recreate()
            page.waitUntil("restored matching project") { views ->
                val field=views.filterIsInstance<android.widget.EditText>().firstOrNull() ?: return@waitUntil false
                field.text.toString()==query && field.selectionStart==query.length &&
                    views.filterIsInstance<TextView>().any { it.text=="ITVX" }
            }
        }
    }

    @Test fun clearingNoMatchesInSavedArticlesKeepsTheBookmarkFilter() {
        val app=androidx.test.core.app.ApplicationProvider.getApplicationContext<android.content.Context>()
        val data=Catalog.read(app.assets)
        val saved=data.posts.first { it.title.startsWith("ITVX") }
        val library=Library(app)
        try {
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                scenario.onActivity { host ->
                    val local=object:android.content.ContextWrapper(host) {
                        override fun getSharedPreferences(name:String,mode:Int):android.content.SharedPreferences {
                            val base=super.getSharedPreferences(name,mode)
                            return object:android.content.SharedPreferences by base {
                                override fun getStringSet(key:String?,defValues:MutableSet<String>?)=
                                    if(key=="bookmarks") mutableSetOf(saved.slug) else base.getStringSet(key,defValues)
                            }
                        }
                    }
                    val state=android.os.Bundle().apply { putBoolean("saved",true) }
                    val page=Page(local,data,library,"Logs",state,false,World.Logs,{}, {},{false},Receiver()) { }
                    val field=page.content.tree().filterIsInstance<android.widget.EditText>().single()
                    field.setText("project that does not exist")
                    val clear=page.content.tree().filterIsInstance<TextView>().single { it.text=="Clear search" }
                    assertTrue(generateSequence<View>(clear) { it.parent as? View }.first { it.isClickable }.performClick())
                    assertTrue(state.getBoolean("saved"))
                    assertEquals("Search saved articles",field.hint)
                    assertEquals("",field.text.toString())
                    assertEquals(setOf(saved.title),page.titles.keys)
                    field.setText("playback itvx")
                    assertEquals(setOf(saved.title),page.titles.keys)
                }
            }
        } finally { library.close() }
    }

    @Test fun filmstripFollowsTheLastPhotoWithoutMovingThePage() {
        ActivityScenario.launch(MainActivity::class.java).use { page ->
            page.arrive(World.About)
            var vertical=0
            var last=""
            page.waitUntil("About photos") { views ->
                val scroll=views.filterIsInstance<android.widget.ScrollView>().firstOrNull() ?: return@waitUntil false
                val strip=views.filterIsInstance<android.widget.HorizontalScrollView>().firstOrNull() ?: return@waitUntil false
                val photos=strip.tree().filterIsInstance<ImageView>().toList()
                if(photos.size<2 || photos.first().drawable==null) return@waitUntil false
                scroll.scrollTo(0,scroll.getChildAt(0).height)
                vertical=scroll.scrollY
                last=photos.last().contentDescription.toString()
                photos.first().performClick()
            }
            page.waitUntil("gallery") { views ->
                if(views.none { it is GalleryImage && it.drawable!=null }) return@waitUntil false
                val pager=views.filterIsInstance<androidx.viewpager.widget.ViewPager>().firstOrNull() ?: return@waitUntil false
                pager.setCurrentItem(requireNotNull(pager.adapter).count-1,true)
                true
            }
            page.waitUntil("last photo") { views ->
                views.filterIsInstance<GalleryImage>().any { it.contentDescription==last && it.drawable!=null }
            }
            page.onActivity { it.onBackPressedDispatcher.onBackPressed() }
            page.waitUntil("returned to About") { views ->
                val strip=views.filterIsInstance<android.widget.HorizontalScrollView>().firstOrNull() ?: return@waitUntil false
                val photo=strip.tree().filterIsInstance<ImageView>().firstOrNull { it.contentDescription==last && it.exposed() }
                    ?: return@waitUntil false
                assertEquals(vertical,views.filterIsInstance<android.widget.ScrollView>().first().scrollY)
                val rect=android.graphics.Rect()
                assertTrue("Selected photo outside the strip",photo.getLocalVisibleRect(rect))
                assertEquals(minOf(strip.width,photo.width),rect.width())
                val title=views.filterIsInstance<TextView>().firstOrNull {
                    it.text.toString()==World.About.title && it.getLocalVisibleRect(rect)
                }
                assertNotNull("Missing restored About heading",title)
                val line=requireNotNull(title?.layout) { "Empty restored About title layout" }
                assertTrue("Invisible restored About title",line.lineCount>0 && line.getLineWidth(0)>0f &&
                    line.getEllipsisCount(0)<line.text.length)
                true
            }
        }
    }

    @Test fun aWideViewportDoesNotEraseThePannedPointOnReturnToPortrait() {
        ActivityScenario.launch(MainActivity::class.java).use { page ->
            page.onActivity { host ->
                val photo=Bitmap.createBitmap(120,240,Bitmap.Config.ARGB_8888)
                fun display(frame:android.os.Bundle,w:Int,h:Int)=GalleryImage(host,false,frame).apply {
                    setImageBitmap(photo)
                    layout(0,0,w,h)
                }
                val portrait=display(androidx.core.os.bundleOf("zoom" to 2f,"x" to .68f,"y" to .4f),360,720)
                val wide=display(portrait.framing(),720,360)
                val bounds=android.graphics.RectF(wide.drawable.bounds)
                wide.imageMatrix.mapRect(bounds)
                assertEquals(360f,bounds.centerX(),.01f)
                val returned=display(wide.framing(),360,720)
                assertEquals(portrait.imageMatrix,returned.imageMatrix)
            }
        }
    }

    @Test fun galleryPinchMagnifiesTheBitmapAndAnAccessibleClickRefitsIt() {
        ActivityScenario.launch(MainActivity::class.java).use { page ->
            page.arrive(World.Work)
            page.waitUntil("first project") { views ->
                val title=views.filterIsInstance<TextView>().firstOrNull { it.text.toString()=="Bitcoin.com Wallet" }
                generateSequence<View>(title) { it.parent as? View }.firstOrNull { it.isClickable }?.performClick()==true
            }
            page.waitUntil("project art") { views ->
                views.filterIsInstance<ImageView>().firstOrNull {
                    it.drawable!=null && it.contentDescription?.endsWith("screenshot 1")==true
                }?.performClick()==true
            }
            lateinit var image:GalleryImage
            fun scale():Float=FloatArray(9).also { image.imageMatrix.getValues(it) }[Matrix.MSCALE_X]
            var fitted=0f
            page.waitUntil("full size artwork") { views ->
                val item=views.filterIsInstance<GalleryImage>().firstOrNull {
                    it.drawable!=null && it.contentDescription?.endsWith("screenshot 1")==true
                }
                if(item!=null) { image=item;fitted=scale() }
                item!=null && fitted>0f
            }
            page.pinch(image) { assertTrue("Fit $fitted, after pinch ${scale()}",scale()>2*fitted) }
            fun clickLabel()=image.createAccessibilityNodeInfo().actionList.single {
                it.id==android.view.accessibility.AccessibilityNodeInfo.ACTION_CLICK
            }.label.toString()
            val before=FloatArray(9)
            page.onActivity {
                assertEquals("Fit image",clickLabel())
                assertTrue(image.contentDescription.contains("Bitcoin market and wallet"))
                image.imageMatrix.getValues(before)
            }
            page.recreate()
            page.waitUntil("zoomed artwork after recreation") { views ->
                val item=views.filterIsInstance<GalleryImage>().firstOrNull {
                    it.drawable!=null && it.contentDescription?.endsWith("screenshot 1")==true && it!==image
                } ?: return@waitUntil false
                image=item
                true
            }
            page.onActivity {
                val after=FloatArray(9)
                image.imageMatrix.getValues(after)
                assertArrayEquals("Lost zoom or focal point",before,after,.01f)
                assertEquals("Fit image",clickLabel())
            }
            page.onActivity { image.performClick() }
            page.waitUntil("original fit") { kotlin.math.abs(scale()-fitted)<.001f }
            page.onActivity { assertEquals("Zoom in",clickLabel()) }
        }
    }
}
