package io.github.acopensource.orbit

import android.os.Bundle
import android.view.View
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.view.doOnLayout
import kotlin.math.roundToInt

internal fun Page.saveReadingPosition() {
    if(scroll.parent!=null) scroll.savePosition(state,dp(60))
    else {
        val src=focus ?: return
        val image=images[src] as? GalleryImage ?: return
        state.putBundle("frame/$src",image.framing())
    }
}

internal fun Page.restoreReadingPosition() {
    if(scroll.parent!=null) scroll.restorePosition(state,dp(60))
}

private fun ScrollView.savePosition(state:Bundle,inset:Int) {
    val root=getChildAt(0) ?: return
    if(!isLaidOut || height==0) return
    if(state.getInt("restored",-1)==scrollY && state.getInt("extent")==root.height) return
    state.remove("restored")
    state.putInt("offset",scrollY)
    if(scrollY<=0) return
    state.putBoolean("end",!canScrollVertically(1))
    val path=state.getIntegerArrayList("anchor") ?: ArrayList<Int>().also { state.putIntegerArrayList("anchor",it) }
    path.clear()
    var node=root
    var y=scrollY+inset-root.top
    while(node is LinearLayout && node.orientation==LinearLayout.VERTICAL) {
        val column=node
        val index=(0 until column.childCount).firstOrNull {
            val child=column.getChildAt(it)
            child.visibility!=View.GONE && y>=child.top && y<child.bottom
        } ?: break
        path.add(index)
        node=column.getChildAt(index)
        y-=node.top
    }
    state.putFloat("fraction",y.toFloat()/node.height.coerceAtLeast(1))
    state.remove("letter")
    if(node is TextView) {
        val layout=node.layout ?: return
        val local=y-node.totalPaddingTop
        if(local !in 0 until layout.height) return
        val line=layout.getLineForVertical(local)
        val top=layout.getLineTop(line)
        state.putInt("letter",layout.getLineStart(line))
        state.putFloat("line",(local-top).toFloat()/(layout.getLineBottom(line)-top).coerceAtLeast(1))
    }
}

private fun ScrollView.target(state:Bundle,inset:Int):Int {
    val raw=state.getInt("offset")
    if(raw<=0) return 0
    val root=getChildAt(0) ?: return raw
    if(state.getBoolean("end")) return (root.bottom-height).coerceAtLeast(0)
    val path=state.getIntegerArrayList("anchor") ?: return raw
    var node=root
    var y=root.top-inset
    for(index in path) {
        node=(node as? LinearLayout)?.getChildAt(index) ?: return raw
        if(node.visibility==View.GONE) return raw
        y+=node.top
    }
    val letter=state.getInt("letter",-1)
    if(node is TextView && letter>=0) {
        val layout=node.layout
        if(layout!=null && letter<=layout.text.length) {
            val line=layout.getLineForOffset(letter)
            val top=layout.getLineTop(line)
            return y+node.totalPaddingTop+top+((layout.getLineBottom(line)-top)*state.getFloat("line")).roundToInt()
        }
    }
    return y+(node.height*state.getFloat("fraction")).roundToInt()
}

internal fun ScrollView.restorePosition(state:Bundle,inset:Int=0,track:Boolean=false) {
    if(!track && state.getInt("offset")<=0) return
    doOnLayout {
        scrollTo(0,target(state,inset))
        state.putInt("restored",scrollY)
        state.putInt("extent",getChildAt(0).height)
        if(track) setOnScrollChangeListener { _,_,_,_,_ -> savePosition(state,inset) }
    }
}
