package io.github.acopensource.orbit

import android.content.Context
import android.graphics.PointF
import android.graphics.Rect
import android.os.SystemClock
import android.view.InputDevice
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.Space
import android.widget.TextView
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin

private typealias ReadingSession = ActivityScenario<MainActivity>

@RunWith(AndroidJUnit4::class)
class ReadingTest {
    private val catalog by lazy { Catalog.read(ApplicationProvider.getApplicationContext<Context>().assets) }

    private fun View.tree():Sequence<View> = sequence {
        yield(this@tree)
        if(this@tree is ViewGroup) for(i in 0 until childCount) yieldAll(getChildAt(i).tree())
    }

    private fun View.visible():Boolean {
        if(!isShown || !isLaidOut) return false
        val bounds=Rect()
        return getGlobalVisibleRect(bounds) && bounds.width()>=width*.98f &&
            generateSequence(this) { it.parent as? View }.all {
                it.alpha>=.995f && it.importantForAccessibility!=View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            }
    }

    private fun <T:Any> ReadingSession.await(description:String,check:(MainActivity)->T?):T {
        val end=SystemClock.uptimeMillis()+12_000L
        var result:T?=null
        do {
            onActivity { result=check(it) }
            result?.let { return it }
            SystemClock.sleep(32)
        } while(SystemClock.uptimeMillis()<end)
        throw AssertionError("Timed out waiting for $description")
    }

    private fun MainActivity.scene()=window.decorView.tree().filterIsInstance<OrbitSurface>().first()

    private fun ReadingSession.press(label:String) {
        val button=await(label) { activity ->
            activity.window.decorView.tree().firstOrNull { it.contentDescription==label && it.visible() }
        }
        onActivity { assertTrue(label,button.performClick()) }
    }

    private fun ReadingSession.page(world:World,level:Int,title:String?=null,
        matches:(SceneScroll)->Boolean={true}):SceneScroll =
        await("${world.label} level $level ${title.orEmpty()}") { activity ->
            val goal=activity.scene().input.goal
            val pane=activity.findViewById<View>(R.id.reader) ?: return@await null
            if(goal.reading!=(level>0) || goal.world!=world || goal.level!=level || !pane.visible()) return@await null
            pane.tree().filterIsInstance<SceneScroll>().firstOrNull { scroll ->
                scroll.visible() && matches(scroll) &&
                    (title==null || scroll.tree().any { it is TextView && it.text.toString()==title })
            }
        }

    private fun ReadingSession.home()=page(World.Work,0,catalog.home.greeting)

    private fun ReadingSession.tabs(selected:String)=await("$selected navigation") { activity ->
        val bar=activity.window.decorView.tree().filterIsInstance<Home>().firstOrNull { it.visible() }
            ?: return@await null
        val controls=bar.tree().filter { it.isClickable }.toList()
        assertEquals(listOf("Home","Work","Logs","About","Résumé","Contact"),controls.map { it.contentDescription })
        assertEquals(listOf(selected),controls.filter { it.isSelected }.map { it.contentDescription })
        assertFalse("Unexpected navigation icon",bar.tree().any { it is ImageView || it is Glyph })
        controls.associate { button ->
            val word=button.tree().filterIsInstance<TextView>().single()
            assertTrue("Hidden navigation word ${word.text}",word.visible())
            assertEquals(button.contentDescription.toString(),word.text.toString())
            assertEquals("Truncated ${word.text}",0,word.layout.getEllipsisCount(0))
            assertTrue("Icon on ${word.text}",word.compoundDrawables.all { it==null })
            word.text.toString() to button
        }
    }

    private fun ReadingSession.enter(world:World):SceneScroll {
        val previous=home()
        touch(tabs("Home").getValue(world.label))
        return page(world,1) { it!==previous }
    }

    private fun ReadingSession.center(scroll:SceneScroll,label:String):View {
        val text=await(label) { scroll.tree().filterIsInstance<TextView>().firstOrNull { it.text.toString()==label } }
        onActivity {
            val child=IntArray(2)
            val parent=IntArray(2)
            text.getLocationInWindow(child)
            scroll.getLocationInWindow(parent)
            scroll.scrollBy(0,child[1]-parent[1]+(text.height-scroll.height)/2)
        }
        return text
    }

    private fun ReadingSession.touch(view:View,drag:Boolean=false) {
        val rect=Rect()
        onActivity { assertTrue("Touch target is offscreen",view.getGlobalVisibleRect(rect)) }
        val start=SystemClock.uptimeMillis()
        var droveCamera=false
        fun send(action:Int,fraction:Float) {
            onActivity { activity ->
                val event=MotionEvent.obtain(start,SystemClock.uptimeMillis(),action,
                    rect.exactCenterX(),rect.top+rect.height()*fraction,0)
                event.source=InputDevice.SOURCE_TOUCHSCREEN
                try { assertTrue("Input rejected",activity.dispatchTouchEvent(event)) }
                finally { event.recycle() }
                if(action==MotionEvent.ACTION_MOVE) {
                    val track=activity.scene().input.track
                    if(track.moving && track.travel>0f) droveCamera=true
                }
            }
        }
        if(!drag) {
            send(MotionEvent.ACTION_DOWN,.5f)
            send(MotionEvent.ACTION_UP,.5f)
            return
        }
        send(MotionEvent.ACTION_DOWN,.8f)
        repeat(15) {
            SystemClock.sleep(18)
            send(MotionEvent.ACTION_MOVE,.8f-(it+1)*.035f)
        }
        SystemClock.sleep(110)
        send(MotionEvent.ACTION_MOVE,.275f)
        send(MotionEvent.ACTION_UP,.275f)
        onActivity { assertEquals("Camera response to drag",it.scene().input.motion,droveCamera) }
    }

    private data class Position(val y:Int,val height:Int,val camera:ScrollTrack)

    private fun ReadingSession.position(scroll:SceneScroll):Position {
        var last:Position?=null
        var since=0L
        return await("stationary reader and camera target") { activity ->
            val current=Position(scroll.scrollY,scroll.height,activity.scene().input.track)
            val now=SystemClock.uptimeMillis()
            if(current!=last) {
                last=current
                since=now
            }
            current.takeIf { scroll.visible() && now-since>=180L }
        }
    }

    private fun restored(before:Position,after:Position) {
        assertTrue("Reader moved from $before to $after",abs(after.y-before.y)<=before.height*.01f)
        assertEquals("Camera distance",before.camera.travel,after.camera.travel,.015f)
        assertEquals("Reading progress",before.camera.fraction,after.camera.fraction,.01f)
        assertEquals("Header position",before.camera.fold,after.camera.fold,.015f)
        assertFalse("Restore registered as a gesture",after.camera.moving)
    }

    private fun SceneScroll.assertSection(world:World) {
        val items=tree()
        fun text(value:String)=items.any { it is TextView && it.text.toString()==value }
        val reading=when(world) {
            World.Work -> text(catalog.projects.first().title) && items.any { it is android.widget.EditText }
            World.Logs -> text(catalog.posts.first().title) && items.any { it is android.widget.EditText }
            World.About -> text(catalog.professional)
            World.Resume -> text(catalog.roles.first().company)
            World.Contact -> items.any { it is RadioScope } && text("Copy email address")
        }
        assertTrue("Missing ${world.label} content after a single tap",reading)
    }

    @Test fun oneTouchPerWordOpensEverySectionFromTheWebSummary() {
        ActivityScenario.launch(MainActivity::class.java).use { session ->
            var page=session.home()
            session.onActivity {
                val copy=page.tree().filterIsInstance<TextView>().map { it.text.toString() }.toList()
                assertTrue(catalog.home.role in copy)
                assertTrue(catalog.home.intro in copy)
            }
            var words=session.tabs("Home")
            for(world in World.entries) {
                session.touch(words.getValue(world.label))
                page=session.page(world,1) { it!==page }
                session.onActivity { page.assertSection(world) }
                words=session.tabs(world.label)
            }
            session.touch(words.getValue("Home"))
            session.home()
            session.tabs("Home")
        }
    }

    private fun ReadingSession.marker(world:World):View {
        val home=home()
        val name="${world.body}, ${world.label}"
        return await("visible $name on the map") {
            val map=home.map?.takeIf { it.visible() } ?: return@await null
            map.tree().singleOrNull {
                it.contentDescription==name && it.isFocusable && it.isClickable && it.getGlobalVisibleRect(Rect())
            }
        }
    }

    private fun View.target(label:Boolean=false):PointF {
        val origin=IntArray(2)
        getLocationInWindow(origin)
        val y=if(label) height-12f*resources.displayMetrics.density else height*.35f
        return PointF(origin[0]+width*.5f,origin[1]+y)
    }

    private fun MainActivity.pointer(start:Long,action:Int,point:PointF) {
        val event=MotionEvent.obtain(start,SystemClock.uptimeMillis(),action,point.x,point.y,0)
        event.source=InputDevice.SOURCE_TOUCHSCREEN
        try { assertTrue("Map touch $action rejected at $point",dispatchTouchEvent(event)) }
        finally { event.recycle() }
    }

    private fun ReadingSession.mapFlight(world:World,label:Boolean=false) {
        val marker=marker(world)
        onActivity { activity ->
            val point=marker.target(label)
            val start=SystemClock.uptimeMillis()
            activity.pointer(start,MotionEvent.ACTION_DOWN,point)
            activity.pointer(start,MotionEvent.ACTION_UP,point)
        }
        fun arrival(returning:Boolean) {
            val destination=if(returning) "Home" else world.label
            await("direct flight to $destination") { activity ->
                val goal=activity.scene().input.goal
                assertEquals(destination,if(returning) World.Work else world,goal.world)
                assertEquals(destination,!returning,goal.reading)
                assertEquals(destination,if(returning) 0 else 1,goal.level)
                val bar=activity.window.decorView.tree().filterIsInstance<Home>().single()
                assertEquals(destination,bar.tree().single { it.isSelected && it.isClickable }.contentDescription)
                val pane=activity.findViewById<View>(R.id.reader)
                if(pane.alpha<.01f) return@await null
                val scroll=pane.tree().filterIsInstance<SceneScroll>().singleOrNull() ?: return@await null
                if(scroll.map==null) scroll.assertSection(world)
                else assertTrue(scroll.tree().any { it is TextView && it.text.toString()==catalog.home.greeting })
                scroll.takeIf { (it.map!=null)==returning && it.visible() && (!returning || it.map?.visible()==true) }
            }
        }
        arrival(false)
        onActivity { it.onBackPressedDispatcher.onBackPressed() }
        arrival(true)
    }

    @Test fun everyPlanetOpensItsSectionAndBackRestoresTheMap() {
        ActivityScenario.launch(MainActivity::class.java).use { session ->
            for(world in World.entries) session.mapFlight(world)
        }
    }

    @Test fun aShortScrollPastAPlanetKeepsItTappableAndReturnsToTheSameLine() {
        ActivityScenario.launch(MainActivity::class.java).use { session ->
            val home=session.home()
            val sun=session.marker(World.Contact)
            val start=SystemClock.uptimeMillis()
            lateinit var down:PointF
            var delta=0f
            session.onActivity { activity ->
                down=sun.target()
                delta=activity.resources.displayMetrics.density*(if(activity.scene().input.motion) 46f else 18f)
                activity.pointer(start,MotionEvent.ACTION_DOWN,down)
            }
            repeat(10) { i ->
                SystemClock.sleep(24)
                session.onActivity { activity ->
                    activity.pointer(start,MotionEvent.ACTION_MOVE,PointF(down.x,down.y-delta*(i+1)/10))
                    assertFalse("Vertical drag opened a section",activity.scene().input.goal.reading)
                }
            }
            SystemClock.sleep(142)
            session.onActivity { activity ->
                val up=PointF(down.x,down.y-delta)
                activity.pointer(start,MotionEvent.ACTION_MOVE,up)
                activity.pointer(start,MotionEvent.ACTION_UP,up)
            }
            val before=session.position(home)
            assertTrue("The summary did not scroll",before.y>0)
            session.mapFlight(World.Contact)
            restored(before,session.position(session.home()))
        }
    }

    @Test fun draggingAPlanetKeepsHomeThenItsMovedLabelOpensTheSection() {
        ActivityScenario.launch(MainActivity::class.java).use { session ->
            val world=World.Logs
            val marker=session.marker(world)
            val sun=session.marker(World.Contact)
            val start=SystemClock.uptimeMillis()
            lateinit var origin:PointF
            var spin=0f
            var distance=0f
            session.onActivity { activity ->
                origin=marker.target()
                spin=if(origin.y>sun.target().y) -1f else 1f
                val root=activity.window.decorView
                distance=minOf(root.width,root.height)*(if(origin.x<root.width*.5f) .36f else -.36f)
                activity.pointer(start,MotionEvent.ACTION_DOWN,origin)
            }
            repeat(12) { i ->
                SystemClock.sleep(18)
                session.onActivity { activity ->
                    activity.pointer(start,MotionEvent.ACTION_MOVE,PointF(origin.x+distance*(i+1)/12f,origin.y))
                    assertFalse("Drag opened a section",activity.scene().input.goal.reading)
                }
            }
            session.onActivity { activity ->
                val input=activity.scene().input
                if(input.motion) {
                    val rotation=input.track.rotation
                    assertEquals(world,rotation.focus)
                    assertTrue("Drag did not rotate the map",rotation.holding && rotation.drag*distance*spin>0f)
                }
                activity.pointer(start,MotionEvent.ACTION_UP,PointF(origin.x+distance,origin.y))
                assertFalse("Release selected a planet",activity.scene().input.goal.reading)
            }
            session.await("map responding to drag") { activity ->
                val input=activity.scene().input
                assertFalse(input.goal.reading)
                assertTrue(marker.isShown)
                val point=marker.target()
                val moved=hypot(point.x-origin.x,point.y-origin.y)
                true.takeIf { if(input.motion) moved>marker.width else moved<2f }
            }
            session.tabs("Home")
            session.mapFlight(world,label=true)
        }
    }

    @Test fun circlingTheSunCanBeCancelledWithoutNavigatingAndRecreationPreservesTheBearing() {
        ActivityScenario.launch(MainActivity::class.java).use { session ->
            val summary=session.home()
            val saturn=session.marker(World.Work)
            val star=session.marker(World.Contact)
            val start=SystemClock.uptimeMillis()
            var radius=0f
            var angle=0f
            var center=PointF()
            var bearing=0f
            var motion=false
            session.onActivity { activity ->
                val scene=activity.scene()
                motion=scene.input.motion
                bearing=scene.bearing
                val origin=saturn.target()
                center=star.target()
                radius=minOf(scene.width,scene.height)*.205f
                val step=if(origin.x>center.x) -radius*.38f else radius*.38f
                angle=atan2(origin.y-center.y,origin.x+step-center.x)
                activity.pointer(start,MotionEvent.ACTION_DOWN,origin)
                activity.pointer(start,MotionEvent.ACTION_MOVE,PointF(origin.x+step,origin.y))
            }
            repeat(27) { i ->
                SystemClock.sleep(18)
                val a=angle+.18f*(i+1)
                session.onActivity { activity ->
                    val here=PointF(center.x+radius*cos(a),center.y+radius*sin(a))
                    activity.pointer(start,MotionEvent.ACTION_MOVE,here)
                    if(i==26) activity.pointer(start,MotionEvent.ACTION_CANCEL,here)
                    assertFalse(activity.scene().input.goal.reading)
                }
            }
            val end=session.await("released orbital drag") { activity ->
                val scene=activity.scene()
                assertFalse(scene.input.track.rotation.holding)
                assertEquals("A captured orbit gesture scrolled the summary",0,summary.scrollY)
                if(!motion) assertEquals(bearing,scene.bearing,0f)
                scene.bearing.takeIf { !motion || it-bearing>3.8f }
            }
            session.recreate()
            session.marker(World.Work)
            session.onActivity { assertEquals(end,it.scene().bearing,.25f) }
            session.tabs("Home")
            session.mapFlight(World.About,label=true)
        }
    }

    @Test fun switchingTabsRestoresAFilterAndReselectingReturnsToTheTop() {
        ActivityScenario.launch(MainActivity::class.java).use { session ->
            val work=session.enter(World.Work)
            val query="Android"
            session.onActivity {
                work.tree().filterIsInstance<android.widget.EditText>().single().setText(query)
            }
            session.await("scrollable results") { true.takeIf { work.canScrollVertically(1) && !work.isLayoutRequested } }
            session.onActivity { work.scrollBy(0,work.height/3) }
            val before=session.position(work)
            assertTrue(before.y>0)
            session.touch(session.tabs("Work").getValue("About"))
            session.page(World.About,1,catalog.professional)
            session.touch(session.tabs("About").getValue("Work"))
            val resumed=session.page(World.Work,1,query)
            restored(before,session.position(resumed))
            session.touch(session.tabs("Work").getValue("Work"))
            session.await("top of filtered Work") { activity ->
                true.takeIf { resumed.scrollY==0 && activity.scene().input.track.travel==0f }
            }
            session.onActivity {
                assertEquals(query,resumed.tree().filterIsInstance<android.widget.EditText>().single().text.toString())
            }
        }
    }

    @Test fun globalSearchOpensBothKindsOfMatchAndBackRestoresTheQuery() {
        val query="playback itvx"
        val post=catalog.posts.single { it.title.startsWith("ITVX") }
        ActivityScenario.launch(MainActivity::class.java).use { session ->
            session.home()
            session.press("Search")
            val search=session.page(World.Work,1) { it.tree().any { v -> v is android.widget.EditText } }
            session.onActivity {
                val field=search.tree().filterIsInstance<android.widget.EditText>().single()
                field.setText(query)
                field.onEditorAction(android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH)
            }
            for((title,world) in listOf(post.title to World.Logs,"ITVX" to World.Work)) {
                val results=session.page(World.Work,1,query)
                val hit=session.center(results,title)
                val before=session.position(results)
                session.touch(hit)
                session.page(world,2,title)
                session.onActivity { it.onBackPressedDispatcher.onBackPressed() }
                restored(before,session.position(session.page(World.Work,1,query)))
            }
        }
    }

    @Test fun homeHighlightOpensTheArticleAndResumesAtItsDateAfterBack() {
        val item=catalog.home.highlights.first()
        val article=catalog.posts.single { item.route=="post/${it.slug}" }
        ActivityScenario.launch(MainActivity::class.java).use { session ->
            val home=session.home()
            val link=session.center(home,item.label)
            val before=session.position(home)
            assertTrue(before.y>0)
            session.touch(link)
            session.page(World.Logs,1,article.title)
            session.onActivity { it.onBackPressedDispatcher.onBackPressed() }
            restored(before,session.position(session.home()))
            session.tabs("Home")
        }
    }

    @Test fun featuredProjectOpensDirectlyThenBackRestoresTheSummaryAndCamera() {
        val featured=catalog.projects.single { it.title==catalog.home.projects.first() }
        ActivityScenario.launch(MainActivity::class.java).use { session ->
            val page=session.home()
            val title=session.center(page,featured.title)
            val before=session.position(page)
            assertTrue("Expected to scroll to featured work",before.y>0)
            session.touch(title)
            session.page(World.Work,1,featured.paragraphs.first()) { it!==page }
            session.onActivity { activity ->
                assertFalse(activity.window.decorView.tree().any { it is Home && it.visible() })
                activity.onBackPressedDispatcher.onBackPressed()
            }
            restored(before,session.position(session.home()))
            session.tabs("Home")
        }
    }

    @Test fun cancellingASkySwipeKeepsWorkThenCompletingItOpensTheArticleIndex() {
        ActivityScenario.launch(MainActivity::class.java).use { session ->
            val work=session.enter(World.Work)
            val before=session.position(work)
            val origin=IntArray(2)
            session.onActivity { work.getLocationInWindow(origin) }
            fun swipe(end:Int) {
                val start=SystemClock.uptimeMillis()
                fun send(action:Int,x:Float) {
                    session.onActivity { activity ->
                        val event=MotionEvent.obtain(start,SystemClock.uptimeMillis(),action,
                            origin[0]+work.width*x,origin[1]+(work.inset+work.hero)*.5f,0)
                        event.source=InputDevice.SOURCE_TOUCHSCREEN
                        try { assertTrue(activity.dispatchTouchEvent(event)) }
                        finally { event.recycle() }
                    }
                }
                send(MotionEvent.ACTION_DOWN,.75f)
                repeat(10) {
                    SystemClock.sleep(18)
                    send(MotionEvent.ACTION_MOVE,.75f-(it+1)*.05f)
                }
                session.onActivity {
                    val input=it.scene().input
                    if(input.motion) assertTrue("No interactive departure",input.approach>0f && input.approach<1f)
                }
                send(end,.25f)
            }
            swipe(MotionEvent.ACTION_CANCEL)
            session.onActivity { assertTrue(it.scene().input.approach<0f) }
            restored(before,session.position(session.page(World.Work,1)))
            session.tabs("Work")
            swipe(MotionEvent.ACTION_UP)
            session.page(World.Logs,1,catalog.posts.first().title)
            session.tabs("Logs")
        }
    }

    @Test fun holdingBetweenPassagesAllowsPanningAndReturnsToTheSameLine() {
        ActivityScenario.launch(MainActivity::class.java).use { session ->
            val page=session.enter(World.About)
            val gap=session.await("About vista") { activity ->
                assertTrue(activity.scene().input.motion)
                page.tree().filterIsInstance<Space>().firstOrNull { it.width>page.width/3 && it.height>page.inset }
            }
            val root=IntArray(2)
            session.onActivity {
                page.scrollBy(0,page.offset(gap)+(gap.height-page.height)/2)
                gap.getLocationInWindow(root)
            }
            val before=session.position(page)
            assertTrue(before.y>0)
            for(end in listOf(MotionEvent.ACTION_UP,MotionEvent.ACTION_CANCEL)) {
                val down=SystemClock.uptimeMillis()
                fun touch(action:Int,x:Float,y:Float) {
                    session.onActivity { activity ->
                        val event=MotionEvent.obtain(down,SystemClock.uptimeMillis(),action,
                            root[0]+gap.width*x,root[1]+gap.height*y,0)
                        event.source=InputDevice.SOURCE_TOUCHSCREEN
                        try { assertTrue(activity.dispatchTouchEvent(event)) }
                        finally { event.recycle() }
                    }
                }
                touch(MotionEvent.ACTION_DOWN,.42f,.5f)
                session.await("unobstructed view") { activity ->
                    val pane=activity.findViewById<View>(R.id.reader)
                    true.takeIf { pane.alpha<.005f && activity.scene().input.track.gaze.z==1f }
                }
                touch(MotionEvent.ACTION_MOVE,.92f,1.65f)
                session.onActivity {
                    val gaze=it.scene().input.track.gaze
                    assertTrue("Pan swallowed by page scroll",gaze.x>.1f && gaze.y>.1f)
                    assertEquals("Pan moved the text",before.y,page.scrollY)
                }
                touch(end,.92f,1.65f)
                restored(before,session.position(page))
                session.onActivity { assertEquals(V.ZERO,it.scene().input.track.gaze) }
            }
        }
    }

    @Test fun scrollingTheProjectSelectsTheForegroundImageForGalleryAndBack() {
        val project=catalog.projects.first { it.images.size==3 }
        val name="${project.imageDescriptions[1]}, screenshot 2"
        ActivityScenario.launch(MainActivity::class.java).use { session ->
            val index=session.enter(World.Work)
            session.touch(session.center(index,project.title))
            val detail=session.page(World.Work,2,project.title)
            val middle=session.await(name) {
                detail.tree().filterIsInstance<ImageView>().firstOrNull { it.contentDescription==name && it.drawable!=null }
            }
            session.onActivity { activity ->
                assertTrue(activity.scene().input.motion)
                assertTrue("Second image already featured",middle.scaleX<.95f)
                val stage=middle.parent.parent as View
                detail.scrollBy(0,detail.offset(stage)+(stage.height-detail.height-detail.inset)/2)
            }
            val before=session.position(detail)
            session.onActivity { assertTrue("Second image never came forward",middle.scaleX>.92f && middle.alpha>.93f) }
            session.touch(middle)
            session.await("second image in gallery") { activity ->
                val current=activity.findViewById<View>(R.id.reader)
                current.tree().filterIsInstance<GalleryImage>().firstOrNull {
                    it.contentDescription==name && it.drawable!=null && it.visible()
                }
            }
            session.onActivity { it.onBackPressedDispatcher.onBackPressed() }
            val returned=session.page(World.Work,2,project.title)
            restored(before,session.position(returned))
            session.await("second image back in focus") {
                returned.tree().filterIsInstance<ImageView>().firstOrNull {
                    it.contentDescription==name && it.drawable!=null && it.scaleX>.92f && it.alpha>.93f
                }
            }
        }
    }

    @Test fun articleDragRecreationAndBackRestoreBothReadingPositions() {
        val post=catalog.posts.first { it.blocks.size>=30 && it.blocks.any { block -> block.isArt } }
        ActivityScenario.launch(MainActivity::class.java).use { session ->
            val index=session.enter(World.Logs)
            val story=session.center(index,post.title)
            val listPosition=session.position(index)
            assertTrue("Expected a scrolled article index",listPosition.y>0)
            session.touch(story)
            val article=session.page(World.Logs,2,post.title)
            assertEquals("Article inherited index scroll",0,session.position(article).y)
            session.touch(article,drag=true)
            val articlePosition=session.position(article)
            assertTrue("Article did not scroll",articlePosition.y>articlePosition.height*.22f)
            session.recreate()
            restored(articlePosition,session.position(session.page(World.Logs,2,post.title)))
            session.onActivity { it.onBackPressedDispatcher.onBackPressed() }
            restored(listPosition,session.position(session.page(World.Logs,1)))
        }
    }

    @Test fun roleBriefsKeepSeparatePositionsAfterReturningFromRelatedWork() {
        val (first,second)=catalog.briefings
        val link=second.links.first { it.route.startsWith("post/") }
        val article=catalog.posts.first { "post/${it.slug}"==link.route }
        ActivityScenario.launch(MainActivity::class.java).use { session ->
            session.enter(World.Work)
            session.press("Role briefs")
            val a=session.page(World.Work,2,first.title)
            assertEquals("Initial role should start at the top",0,session.position(a).y)
            session.touch(a,drag=true)
            val firstPosition=session.position(a)
            assertTrue("First brief did not scroll",firstPosition.y>0)
            session.press("Next role")
            val b=session.page(World.Work,2,second.title)
            assertEquals("Next brief inherited prior scroll",0,session.position(b).y)
            val destination=session.center(b,link.label)
            val secondPosition=session.position(b)
            assertTrue("Expected a scrolled second brief",secondPosition.y>0)
            session.touch(destination)
            session.page(World.Logs,3,article.title)
            session.onActivity { it.onBackPressedDispatcher.onBackPressed() }
            restored(secondPosition,session.position(session.page(World.Work,2,second.title)))
            session.press("Previous role")
            restored(firstPosition,session.position(session.page(World.Work,2,first.title)))
        }
    }
}
