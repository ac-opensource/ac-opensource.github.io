package io.github.acopensource.orbit

import android.opengl.GLES30.*
import kotlin.math.*

internal class Exposure(private val scatter:Program,private val shutter:Program) {
    private val frame=IntArray(3)
    private val images=IntArray(4)
    private var width=0
    private var height=0
    private var smallW=0
    private var smallH=0
    private var ready=false

    init {
        glGenTextures(images.size,images,0)
        glGenFramebuffers(frame.size,frame,0)
        shutter.use()
        shutter.set("image",6)
        shutter.set("rangeMap",7)
        shutter.set("glow",8)
    }

    private fun image(slot:Int,w:Int,h:Int,depth:Boolean=false) {
        val name=images[slot]
        val filter=if(depth) GL_NEAREST else GL_LINEAR
        glActiveTexture(GL_TEXTURE6+slot)
        glBindTexture(GL_TEXTURE_2D,name)
        glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_S,GL_CLAMP_TO_EDGE)
        glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_T,GL_CLAMP_TO_EDGE)
        glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MAG_FILTER,filter)
        glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,filter)
        if(depth) glTexImage2D(GL_TEXTURE_2D,0,GL_DEPTH_COMPONENT24,w,h,0,GL_DEPTH_COMPONENT,GL_UNSIGNED_INT,null)
        else glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA8,w,h,0,GL_RGBA,GL_UNSIGNED_BYTE,null)
        glFramebufferTexture2D(GL_FRAMEBUFFER,if(depth) GL_DEPTH_ATTACHMENT else GL_COLOR_ATTACHMENT0,GL_TEXTURE_2D,name,0)
    }

    private fun allocate(w:Int,h:Int) {
        width=w
        height=h
        smallW=max(w/4,1)
        smallH=max(h/4,1)
        glBindFramebuffer(GL_FRAMEBUFFER,frame[0])
        image(0,w,h)
        image(1,w,h,true)
        ready=glCheckFramebufferStatus(GL_FRAMEBUFFER)==GL_FRAMEBUFFER_COMPLETE
        for(i in 1..2) {
            glBindFramebuffer(GL_FRAMEBUFFER,frame[i])
            image(i+1,smallW,smallH)
            ready=ready && glCheckFramebufferStatus(GL_FRAMEBUFFER)==GL_FRAMEBUFFER_COMPLETE
        }
    }

    fun start(w:Int,h:Int):Boolean {
        if(width!=w || height!=h) allocate(w,h)
        glBindFramebuffer(GL_FRAMEBUFFER,if(ready) frame[0] else 0)
        return ready
    }

    private fun light(target:Int,sampler:Int,dx:Float,dy:Float) {
        glBindFramebuffer(GL_FRAMEBUFFER,frame[target])
        scatter.set("collect",if(sampler==6) 1 else 0)
        scatter.set("image",sampler)
        scatter.set("axis",dx,dy)
        glDrawArrays(GL_TRIANGLES,0,3)
    }

    fun develop(c:Camera,view:FloatArray,last:Camera,prior:FloatArray,exposure:Float,p:Pose) {
        if(!ready) return
        glDisable(GL_DEPTH_TEST)
        glDisable(GL_BLEND)
        glViewport(0,0,smallW,smallH)
        scatter.use()
        val portionX=c.width/width
        val portionY=c.height/height
        scatter.set("texel",portionX/smallW,portionY/smallH)
        val radius=min(width,height)*.0036f
        light(1,6,0f,0f)
        scatter.set("texel",1f/smallW,1f/smallH)
        light(2,8,radius/smallW,0f)
        light(1,9,0f,radius/smallH)
        glBindFramebuffer(GL_FRAMEBUFFER,0)
        glViewport(0,0,width,height)
        shutter.frame(c,view)
        if(exposure>0f) shutter.previous(last,prior)
        shutter.set("shutter",exposure)
        shutter.set("portion",portionX,portionY)
        val blend=p.shift?.let { smooth(.04f,.93f,it.t) } ?: 1f
        val home=if(p.homeEdge!=null && (p.world==World.Work || p.radial)) p.title*(1f-smooth(.14f,.36f,p.landing)) else 0f
        val reading=max(home,smooth(.574f,.852f,p.descent))*(1f-p.gaze.z)*(1f-smooth(.74f,.99f,p.map))
        shutter.set("summary",home,p.homeEdge ?: 0f)
        shutter.set("descent",reading,blend,width.toFloat()/height,p.vista.y*p.fold)
        if(reading>0f) {
            shutter.set("windowA",p.light.first)
            shutter.set("windowB",p.light.second)
            shutter.set("windowC",p.light.third)
            shutter.set("windowD",p.light.fourth)
            p.shift?.light?.let {
                shutter.set("priorA",it.first)
                shutter.set("priorB",it.second)
                shutter.set("priorC",it.third)
                shutter.set("priorD",it.fourth)
            }
        }
        shutter.set("texel",1f/width,1f/height)
        glDrawArrays(GL_TRIANGLES,0,3)
        glEnable(GL_DEPTH_TEST)
        glEnable(GL_BLEND)
    }
}
