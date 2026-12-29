package io.github.acopensource.orbit

import android.content.Context
import android.graphics.Color
import kotlin.math.*
import android.text.InputType
import android.view.*
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.*
import androidx.core.widget.doAfterTextChanged

internal fun Page.index() {
    val list=column()
    var query=state.getString("query","").orEmpty()
    var onlySaved=state.getBoolean("saved")
    var refreshFilter:(()->Unit)?=null
    val bookmarks=prefs.getStringSet("bookmarks",emptySet()).orEmpty()
    val field=EditText(context)
    val clear=icon(Mark.Close,Paper,18)
    var shown:Results?=null
    var showingMenu=false
    var showingSaved=false
    fun finishEditing() {
        field.clearFocus()
        context.getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(view.windowToken,0)
    }
    fun display() {
        val menu=kind=="menu" && query.isBlank()
        val results=catalog.search(kind,query,if(onlySaved) bookmarks else null)
        if(shown==results && showingMenu==menu && showingSaved==onlySaved) return
        shown=results
        showingMenu=menu
        showingSaved=onlySaved
        scroll.removeShots(list)
        images.clear()
        titles.clear()
        list.removeAllViews()
        val projects=if(kind=="public") catalog.projects.filter { it.group=="Public" } else results.projects
        val posts=results.posts
        if(menu) {
            list.gap(26)
            list.chapter("Projects",26)
            list.gap(7)
            catalog.home.projects.forEach { project ->
                list.entry(project,color=tint) { open("project/$project") }
            }
            list.sky(69)
            list.chapter("Recent articles",26)
            list.gap(7)
            catalog.home.highlights.forEach { item ->
                list.entry(item.label,color=World.Logs.tint) { open(item.route) }
            }
            list.sky(69)
            list.external("Website",SITE,tint)
            list.entry("Credits",color=tint) { open("credits") }
            return
        } else if(projects.isEmpty() && posts.isEmpty()) {
            list.gap(26)
            val emptyLibrary=onlySaved && bookmarks.isEmpty()
            list.heading(if(emptyLibrary) "No saved articles yet" else "No matches",24)
            list.gap(10)
            list.copy(when {
                emptyLibrary -> "Tap the bookmark in an article to keep it here."
                onlySaved -> "Try another topic or switch to All logs to search every article."
                kind=="Work" -> "Try a project name or technology."
                kind=="Logs" -> "Try another title or topic."
                else -> "Try another project, technology or topic."
            })
            list.entry(if(emptyLibrary) "Show all articles" else "Clear search",color=tint) {
                if(emptyLibrary) {
                    onlySaved=false
                    state.putBoolean("saved",false)
                    refreshFilter?.invoke()
                }
                if(field.text.isNotEmpty()) field.setText("") else display()
                finishEditing()
            }
            return
        }
        if(kind=="menu") {
            if(projects.isNotEmpty()) {
                list.gap(24)
                list.overline("Projects   /   ${projects.size}",World.Work.tint)
                for(p in projects) {
                    titles[p.title]=list.entry(p.title,"${p.domain}  ·  ${p.group}",color=World.Work.tint) {
                        open("project/${p.title}")
                    }
                }
            }
            if(posts.isNotEmpty()) {
                list.gap(24)
                list.overline("Articles   /   ${posts.size}",World.Logs.tint)
                for(post in posts) {
                    val saved=if(post.slug in bookmarks) "  ·  Saved" else ""
                    val detail="${post.published()}  ·  ${post.duration}$saved"
                    titles[post.title]=list.entry(post.title,detail,color=World.Logs.tint) {
                        open("post/${post.slug}")
                    }
                }
            }
            return
        }
        for ((group,entries) in projects.groupBy { it.group }) {
            entries.forEachIndexed { i,p ->
                if(i==0 && kind!="public") {
                    if(list.childCount>0) list.sky(102,.91f)
                    else list.gap(if(short) 14 else 28)
                    list.overline("$group   /   ${entries.size}",World.Work.tint)
                    list.gap(15)
                } else if(i>0) list.sky(if(p.group=="Archive") 50 else 73)
                projectScene(list,p)
            }
        }
        if(posts.isNotEmpty()) {
            if(projects.isNotEmpty()) list.sky(103)
            else list.gap(if(short) 16 else 33)
            posts.forEachIndexed { i,post ->
                if(i>0) list.sky(if(i%3==0) 124 else 81,.94f)
                story(list,post,post.slug in bookmarks)
            }
        }
    }

    if(kind=="Work") {
        word("Role briefs",color=tint,width=if(width<365) 80 else 92) { open("briefs") }
    } else if(kind=="Logs") {
        lateinit var flag:TextView
        fun updateFlag() {
            flag.text=if(onlySaved) "All logs" else "Saved"
            flag.contentDescription=if(onlySaved) "Show all articles" else "Show saved articles"
            field.hint=if(onlySaved) "Search saved articles" else "Search articles"
        }
        flag=word("Saved","Show saved articles",tint,68) {
            onlySaved=!onlySaved
            state.putBoolean("saved",onlySaved)
            updateFlag()
            display()
            scroll.scrollTo(0,0)
        }
        refreshFilter=::updateFlag
        updateFlag()
    }
    if(kind!="public") {
        val search=row()
        search.put(icon(Mark.Search,tint,19),21,46)
        field.apply {
            hint=when(kind) {
                "Work" -> "Search projects"
                "Logs" -> if(onlySaved) "Search saved articles" else "Search articles"
                else -> if(context.resources.configuration.run { screenWidthDp<380 || fontScale>1.25f })
                    "Search all" else "Search projects and articles"
            }
            isSingleLine=true
            inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            imeOptions=EditorInfo.IME_ACTION_SEARCH
            typeface=body
            textSize=15f
            setShadowLayer(6*density,0f,density,Color.BLACK)
            setTextColor(Paper)
            setHintTextColor(Pale)
            background=null
            setText(query)
            setSelection(length())
            pad(11,7,0,7)
            doAfterTextChanged {
                query=it.toString()
                state.putString("query",query)
                clear.visibility=if(query.isEmpty()) View.INVISIBLE else View.VISIBLE
                display()
                scroll.scrollTo(0,0)
            }
            setOnEditorActionListener { _,id,event ->
                if(id==EditorInfo.IME_ACTION_SEARCH || event?.keyCode==KeyEvent.KEYCODE_ENTER ||
                    event?.keyCode==KeyEvent.KEYCODE_NUMPAD_ENTER) {
                    if(event==null || event.action==KeyEvent.ACTION_UP) finishEditing()
                    true
                } else false
            }
        }
        if(kind=="menu" && !state.getBoolean("entered")) queryField=field
        search.put(field,0,FIT,1f)
        clear.visibility=if(query.isEmpty()) View.INVISIBLE else View.VISIBLE
        clear.action("Clear search") {
            field.setText("")
            if(field.requestFocus()) {
                context.getSystemService(InputMethodManager::class.java)?.showSoftInput(field,InputMethodManager.SHOW_IMPLICIT)
            }
        }
        search.put(clear,48,48)
        content.put(search)
    }
    content.put(list)
    display()
}

internal fun Page.projectScene(list:LinearLayout,p:Project) {
    val scene=column()
    val title=label(p.title,if(p.group=="Archive") 29f else 34f,Paper,headlineFace,-.046f)
    titles[p.title]=title
    val placard=column()
    title.setLineSpacing(0f,.979f)
    val line=row()
    line.put(title,0,FIT,1f)
    line.gap(12)
    line.put(icon(Mark.Next,World.Work.tint,25),32,36)
    placard.put(line)
    placard.gap(5)
    placard.put(label(p.domain,15.5f,Paper,body,-.015f))
    scene.put(placard)
    lift(placard)
    if(p.images.isNotEmpty()) {
        scene.gap(9)
        artwork(scene,p)
    } else p.paragraphs.firstOrNull()?.let {
        scene.gap(15)
        val text=label(it.substringBefore(". ")+if(". " in it) "." else "",16f,Pale,body)
        text.setLineSpacing(dp(5).toFloat(),1f)
        scene.put(text)
        lift(text,.68f)
    }
    scene.action("${p.title}, ${p.domain}") { open("project/${p.title}") }
    list.put(scene)
}

private fun Page.story(list:LinearLayout,post:Post,saved:Boolean) {
    val scene=column()
    scene.clipChildren=false
    val details=row()
    val calendar=post.published()
    details.put(label("${calendar.uppercase()}     ${post.duration.uppercase()}",11.7f,World.Logs.tint,mono,.092f),0,FIT,1f)
    if(saved) details.put(icon(Mark.Saved,World.Logs.tint,19),21,22)
    scene.put(details)
    lift(details,.5f)
    scene.gap(13)
    val headline=label(post.title,if(width<365) 27f else 30.5f,Paper,headlineFace,-.041f,balanced=true)
    titles[post.title]=headline
    headline.setLineSpacing(0f,.974f)
    scene.put(headline)
    scene.gap(16)
    val deck=label(post.summary,16f,Pale,body,-.007f)
    deck.setLineSpacing(dp(5).toFloat(),1f)
    scene.put(deck)
    scene.action("${post.title}, $calendar, ${post.duration}"+if(saved) ", saved" else "") { open("post/${post.slug}") }
    list.put(scene)
    scroll.layer(headline) { t,enter,exit ->
        headline.pivotX=0f
        headline.pivotY=headline.height*.5f
        headline.scaleX=1f-.147f*enter+.037f*exit
        headline.scaleY=headline.scaleX
        headline.translationY=density*(t*4f+enter*19f-exit*5f)
        headline.alpha=1f-.66f*enter-.61f*exit
    }
    lift(deck,1.33f)
}
