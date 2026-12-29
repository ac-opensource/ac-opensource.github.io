package io.github.acopensource.orbit

import android.content.res.AssetManager
import android.opengl.GLES30.*
import android.opengl.Matrix
import android.os.Trace
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.channels.FileChannel
import java.io.FileInputStream
import kotlin.math.*

internal inline fun <T> trace(name:String,block:()->T):T {
    Trace.beginSection(name)
    try { return block() } finally { Trace.endSection() }
}

internal class Program(vertex: String, fragment:String) {
    private val id = glCreateProgram()
    private val slots = hashMapOf<String, Int>()
    private fun shader(kind: Int, code: String) {
        val part=glCreateShader(kind)
        glShaderSource(part,code)
        glCompileShader(part)
        val state=IntArray(1)
        glGetShaderiv(part, GL_COMPILE_STATUS,state,0)
        check(state[0]==GL_TRUE) { glGetShaderInfoLog(part) }
        glAttachShader(id,part)
        glDeleteShader(part)
    }
    init {
        shader(GL_VERTEX_SHADER,vertex)
        shader(GL_FRAGMENT_SHADER,fragment)
        glLinkProgram(id)
        val status=IntArray(1)
        glGetProgramiv(id,GL_LINK_STATUS,status,0)
        check(status[0]==GL_TRUE){ glGetProgramInfoLog(id) }
    }
    private fun loc(name:String)=slots.getOrPut(name) { glGetUniformLocation(id,name) }
    fun use(){ glUseProgram(id) }
    fun set(name:String,x:Int)=glUniform1i(loc(name),x)
    fun set(name:String,x:Float)=glUniform1f(loc(name),x)
    fun set(name:String,x:Float,y:Float)=glUniform2f(loc(name),x,y)
    fun set(name:String,v:V)=glUniform3f(loc(name),v.x,v.y,v.z)
    fun set(name:String,x:Float,y:Float,z:Float,w:Float)=glUniform4f(loc(name),x,y,z,w)
    fun model(m:FloatArray)=glUniformMatrix4fv(loc("model"),1,false,m,0)
    fun previous(c:Camera, old:FloatArray) {
        set("previousLens",2f*c.focal/c.width,2f*c.focal/c.height,2f*c.cx/c.width-1f,1f-2f*c.cy/c.height)
        set("previousEye",c.eye)
        glUniformMatrix3fv(loc("previousView"),1,false,old,0)
    }
    fun frame(c:Camera, axes:FloatArray) {
        use()
        set("frustum",2f*c.focal/c.width,2f*c.focal/c.height,2f*c.cx/c.width-1f,1f-2f*c.cy/c.height)
        set("eye",c.eye)
        glUniformMatrix3fv(loc("axes"),1,false,axes,0)
    }
}

private class Mesh(buffer:ByteBuffer,val dust:Boolean) {
    val vao:Int
    private val stride=if(dust) 9 else 10
    private val count=buffer.int/stride
    init {
        val id=IntArray(1)
        glGenVertexArrays(1,id,0)
        vao=id[0]
        glBindVertexArray(vao)
        glGenBuffers(1,id,0)
        glBindBuffer(GL_ARRAY_BUFFER,id[0])
        val bytes=count*stride*4
        glBufferData(GL_ARRAY_BUFFER,bytes,buffer,GL_STATIC_DRAW)
        buffer.position(buffer.position()+bytes)
        var offset=0
        val attrs=if(dust) intArrayOf(3,4,2) else intArrayOf(3,3,4)
        attrs.forEachIndexed { i, n ->
            glEnableVertexAttribArray(i)
            glVertexAttribPointer(i,n,GL_FLOAT,false,stride*4,offset*4)
            offset+=n
        }
        glBindVertexArray(0)
    }
    fun draw(instances:Int=1) {
        glBindVertexArray(vao)
        if(instances>1) glDrawArraysInstanced(GL_TRIANGLES,0,count,instances)
        else glDrawArrays(if(dust) GL_POINTS else GL_TRIANGLES,0,count)
    }
}

internal class Cosmos(private val assets:AssetManager) {
    private lateinit var optics:Exposure
    private var lastWorld:World?=null
    private var displayWidth=0
    private var displayHeight=0
    private val camera=Camera()
    private val view=FloatArray(9)
    private val model=FloatArray(16)
    private lateinit var skies:Array<Program>
    private lateinit var curves:Program
    private lateinit var solid:Program
    private lateinit var dust:Program
    private lateinit var streaks:Program
    private lateinit var relay:Mesh
    private lateinit var rock:Mesh
    private lateinit var stars:Mesh
    private lateinit var rings:Mesh
    private val lastCamera=Camera()
    private val prior=FloatArray(9)
    private val key=V(-.702f,-.697f,.129f)
    private fun region(name:String):ByteBuffer =
        assets.openFd(name).use { descriptor ->
            FileInputStream(descriptor.fileDescriptor).use { input ->
                input.channel.map(FileChannel.MapMode.READ_ONLY,descriptor.startOffset,descriptor.length)
                    .order(ByteOrder.LITTLE_ENDIAN)
            }
        }

    fun load() {
        trace("Orbit programs") { programs() }
        trace("Orbit resources") { resources() }
        warmed=false
        displayWidth=0
        displayHeight=0
    }

    private fun programs() {
        fun code(name:String)=assets.open(name).bufferedReader().use { it.readText() }
        val screen="""#version 300 es
            void main(){
                vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
                gl_Position=vec4(p*2.-1.,0.,1.);
            }"""
        optics=Exposure(Program(screen,code("halation.frag")),Program(screen,code("shutter.frag")))
        val sky=code("space.frag")
        skies=Array(World.entries.size) { group -> Program(screen,sky.replace("#version 300 es","#version 300 es\n#define GROUP $group")).apply {
            use()
            set("maps",2)
            set("sky",3)
            set("bandProfile",4)
            set("grain",0)
            set("earth",1)
            set("altitude",10)
            set("relief",11)
        } }
        curves=Program(code("orbit.vert"),code("orbit.frag"))
        solid=Program(code("solid.vert"),code("solid.frag"))
        dust=Program(code("dust.vert"),code("dust.frag"))
        streaks=Program(code("trail.vert"),code("trail.frag"))
    }

    private fun resources() {
        val ids=IntArray(12)
        val data=region("scene.orbit")
        glGenTextures(5,ids,0)
        glGenTextures(2,ids,10)
        glActiveTexture(GL_TEXTURE0)
        glBindTexture(GL_TEXTURE_3D,ids[0])
        glTexParameteri(GL_TEXTURE_3D,GL_TEXTURE_MIN_FILTER,GL_LINEAR)
        glTexParameteri(GL_TEXTURE_3D,GL_TEXTURE_MAG_FILTER,GL_LINEAR)
        glTexImage3D(GL_TEXTURE_3D,0,GL_RGBA8,64,64,64,0,GL_RGBA,GL_UNSIGNED_BYTE,data)
        data.position(64*64*64*4)
        glActiveTexture(GL_TEXTURE2)
        glBindTexture(GL_TEXTURE_2D_ARRAY,ids[2])
        glTexParameteri(GL_TEXTURE_2D_ARRAY,GL_TEXTURE_WRAP_T,GL_CLAMP_TO_EDGE)
        glTexParameteri(GL_TEXTURE_2D_ARRAY,GL_TEXTURE_MIN_FILTER,GL_LINEAR_MIPMAP_LINEAR)
        glTexParameteri(GL_TEXTURE_2D_ARRAY,GL_TEXTURE_MAG_FILTER,GL_LINEAR)
        glTexImage3D(GL_TEXTURE_2D_ARRAY,0,GL_RGBA8,2048,1024,3,0,GL_RGBA,GL_UNSIGNED_BYTE,region("planets.orbit"))
        glGenerateMipmap(GL_TEXTURE_2D_ARRAY)
        fun upload(slot:Int,width:Int,height:Int,format:Int,channels:Int,bytes:Int) {
            glActiveTexture(GL_TEXTURE0+slot)
            glBindTexture(GL_TEXTURE_2D,ids[slot])
            glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_T,GL_CLAMP_TO_EDGE)
            glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_LINEAR_MIPMAP_LINEAR)
            glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MAG_FILTER,GL_LINEAR)
            glTexImage2D(GL_TEXTURE_2D,0,format,width,height,0,channels,GL_UNSIGNED_BYTE,data)
            glGenerateMipmap(GL_TEXTURE_2D)
            data.position(data.position()+bytes)
        }
        upload(1,2048,1024,GL_RG8,GL_RG,2048*1024*2)
        upload(3,2048,1024,GL_R8,GL_RED,2048*1024)
        upload(4,2048,1,GL_RGBA8,GL_RGBA,2048*4)
        upload(10,1440,720,GL_R8,GL_RED,1440*720)
        upload(11,512,512,GL_RGBA8,GL_RGBA,512*512*4)
        glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_T,GL_REPEAT)
        stars=Mesh(data,true)
        rings=Mesh(data,true)
        relay=Mesh(data,false)
        rock=Mesh(data,false)
        check(!data.hasRemaining())
        glDepthFunc(GL_LEQUAL)
        glEnable(GL_DEPTH_TEST)
        glClearColor(.016f,.027f,.065f,1f)
        check(glGetError()==GL_NO_ERROR) { "Could not upload scene" }
    }

    private var warmed=false
    private fun prepare(p:Pose)=trace("Orbit pipelines") {
        glEnable(GL_SCISSOR_TEST)
        glScissor(0,0,8,8)
        val test=World.entries
        for(id in test) sky(p,id,camera.destination,p.world,.65f,0f,false)
        glEnable(GL_BLEND)
        glBlendFunc(GL_ONE,GL_ONE_MINUS_SRC_ALPHA)
        for(id in test) sky(p,id,V.ZERO,p.to,0f,.49f,true)
        glDisable(GL_BLEND)
        glDisable(GL_SCISSOR_TEST)
        glFlush()
        glClear(GL_COLOR_BUFFER_BIT or GL_DEPTH_BUFFER_BIT)
        warmed=true
    }

    private fun transform(p:V, size:Float=1f, roll:Float=0f, pitch:Float=0f, yaw:Float=0f) {
        Matrix.setIdentityM(model,0)
        Matrix.translateM(model,0,p.x,p.y,p.z)
        if(roll!=0f) Matrix.rotateM(model,0,roll,0f,0f,1f)
        if(pitch!=0f) Matrix.rotateM(model,0,pitch,1f,0f,0f)
        if(yaw!=0f) Matrix.rotateM(model,0,yaw,0f,1f,0f)
        Matrix.scaleM(model,0,size,size,size)
    }

    private fun particles(mesh:Mesh,layer:Int,alpha:Float) {
        dust.set("layer",layer)
        dust.set("opacity",alpha)
        dust.model(model)
        mesh.draw()
    }

    private fun bodies(p:Pose, id:World, center:V) {
        val view=camera.view(center)
        if(view.z < -2.7f || view.z>17f) return
        val time=p.seconds
        if(id==World.Contact) {
            val a=time*.113f
            val pos=center+V(.312f+.118f*cos(a),-.27f+.057f*sin(a),2.35f+.075f*cos(a))
            transform(pos,.154f,-24f+9f*sin(a),18f+7f*sin(a*.84f),-19f+22f*cos(a))
            solid.set("mode",0)
            solid.model(model)
            relay.draw()
        }
        if(id==World.Logs) {
            val angle=time*.061f-.28f
            val x=1.33f*cos(angle)
            val y=.83f-.42f*sin(angle)
            transform(center+V(x,y,1.84f*sin(angle)),.067f,-34f,23f+time*1.9f,24f+time*5.9f)
            solid.set("mode",3)
            solid.model(model)
            rock.draw()
            val outer=time*.033f+1.73f
            transform(center+V(1.83f*cos(outer),.69f*cos(outer)-.82f,1.35f*sin(outer)),.042f,73f,12f+time*3f)
            solid.model(model)
            rock.draw()
        }
        if(id==World.Work) {
            transform(center)
            solid.set("mode",1)
            solid.model(model)
            rock.draw(120)
        }
    }

    private fun clusters(id:World,center:V) {
        val range=camera.view(center).z
        val intensity=smooth(-2f,.7f,range)*smooth(19f,6f,range)
        if(intensity==0f) return
        if(id==World.Work) {
            transform(center,roll=19.2f,pitch=20.42f)
            particles(rings,1,intensity*.38f)
        }
    }

    private fun sky(p:Pose,id:World,center:V,other:World,t:Float,flare:Float,front:Boolean,
        ratio:Float=1f,fade:Float=1f,chart:Float=0f,sun:V=V.ZERO,backdrop:Boolean=false) {
        val c=camera
        val shader=skies[id.ordinal]
        shader.frame(c,view)
        shader.set("lens",c.cx,c.height-c.cy,c.focal,c.span)
        shader.set("center",(center-c.eye)*(1f/ratio))
        shader.set("worldScale",ratio)
        shader.set("opacity",fade)
        shader.set("chart",chart)
        shader.set("backdrop",if(backdrop) 1 else 0)
        if(chart>0f) shader.set("sunlight",sun)
        if(id==World.Resume) shader.set("earthrise",c.earthrise)
        shader.set("resolution",c.width,c.height)
        shader.set("front",if(front) 1 else 0)
        shader.set("other",other.ordinal)
        shader.set("mixTint",t)
        shader.set("glint",flare)
        shader.set("time",p.seconds)
        shader.set("dive",p.descent)
        shader.set("overlay",p.overlay*p.title*(1f-chart))
        glDrawArrays(GL_TRIANGLES,0,3)
    }

    private fun region(v:V,r:Float):Boolean {
        val c=camera
        if(v.z< -r) return false
        if(v.z<=r+.04f) {
            glScissor(0,0,c.width.toInt(),c.height.toInt())
            return true
        }
        val k=v.z*v.z-r*r
        val x=c.cx+c.focal*v.x*v.z/k
        val y=c.height-c.cy+c.focal*v.y*v.z/k
        val dx=c.focal*r*sqrt(k+v.x*v.x)/k+1
        val dy=c.focal*r*sqrt(k+v.y*v.y)/k+1
        val left=max(0,(x-dx).toInt())
        val bottom=max(0,(y-dy).toInt())
        val right=min(c.width.toInt(),(x+dx).toInt())
        val top=min(c.height.toInt(),(y+dy).toInt())
        if(right<=left || top<=bottom) return false
        glScissor(left,bottom,right-left,top-bottom)
        return true
    }

    private fun system(p:Pose,field:OrbitalField) {
        val c=camera
        val anchor=field.anchor
        val weight=p.map
        sky(p,p.world,V.ZERO,World.About,weight,0f,false,chart=weight,backdrop=true)
        glEnable(GL_BLEND)
        glBlendFunc(GL_ONE,GL_ONE)
        val gain=smooth(.32f,.995f,weight)
        if(gain>0f) {
            glDepthMask(false)
            curves.frame(c,view)
            curves.set("scale",1f/anchor.size)
            curves.set("gain",gain)
            curves.set("pixels",c.width*.5f,c.height*.5f)
            curves.set("lineWidth",max(1.4f,field.field.density*c.width/field.field.width*1.07f))
            for(body in field.paths) {
                if(body.world==World.Contact) continue
                curves.set("origin",body.path.origin-anchor.point)
                curves.set("selected",if(p.tracing==body.world) 1f else if(p.tracing==World.Contact) .31f else 0f)
                curves.set("u",body.path.axis)
                curves.set("v",body.path.minor)
                curves.set("phase",body.phase)
                val tint=body.world.tint
                curves.set("color",V((tint ushr 16 and 255)/255f,(tint ushr 8 and 255)/255f,(tint and 255)/255f))
                glDrawArrays(GL_TRIANGLES,0,1032)
            }
            glDepthMask(true)
        }
        glBlendFunc(GL_ONE,GL_ONE_MINUS_SRC_ALPHA)
        glEnable(GL_SCISSOR_TEST)
        val others=smooth(.37f,.715f,weight)
        fun draw(body:Orbit) {
            val leading=body===anchor
            if(!leading && others==0f) return
            val id=body.world
            val center=field.center(body)
            val ratio=field.ratio(body)
            if(!region(c.view(center),ratio*3.62f)) return
            val light=V(-body.point.x,-body.point.y,-body.point.z-.91f).normalized()
            val presence=if(leading) weight else 1f
            sky(p,id,center,id,0f,if(leading) .49f*(1f-weight) else 0f,true,ratio,
                if(leading) 1f else others,presence,light)
        }
        for(body in field.paths) if(body!==anchor) draw(body)
        draw(anchor)
        glDisable(GL_SCISSOR_TEST)
    }

    fun draw(pose:Pose,port:Port,outputWidth:Int,outputHeight:Int,dt:Float,scale:Float):MapFrame? {
        val p=if(pose.focus!=null && pose.radial) pose.copy(from=pose.focus,to=pose.focus) else pose
        val c=camera
        val factor=if(optics.start(outputWidth,outputHeight)) scale else 1f
        val w=(outputWidth*factor).roundToInt().coerceAtLeast(1)
        val h=(outputHeight*factor).roundToInt().coerceAtLeast(1)
        glViewport(0,0,w,h)
        c.position(p,port,w.toFloat(),h.toFloat())
        val speed=p.speed
        glDepthMask(true)
        glDisable(GL_BLEND)
        glClear(GL_COLOR_BUFFER_BIT or GL_DEPTH_BUFFER_BIT)
        glBindVertexArray(0)
        view[0]=c.right.x; view[1]=c.right.y; view[2]=c.right.z
        view[3]=c.up.x; view[4]=c.up.y; view[5]=c.up.z
        view[6]=c.forward.x; view[7]=c.forward.y; view[8]=c.forward.z
        if(!warmed) prepare(p)
        val field=c.system
        if(field!=null) system(p,field)
        else {
            val both=p.from!=p.to && p.jump>.012f
            val t=smooth(.19f,.76f,p.jump)
            if(both) {
                sky(p,p.to,c.arrival,p.from,1f-t,.49f*smooth(.71f,.93f,p.jump),false)
                glEnable(GL_BLEND)
                glBlendFunc(GL_ONE,GL_ONE_MINUS_SRC_ALPHA)
                p.diversion?.let { sky(p,it.previous,c.previousTarget,p.from,1f-t,0f,true) }
            }
            if(!both || c.view(V.ZERO).z> -2.8f) {
                sky(p,p.from,V.ZERO,if(both) p.to else p.from,t,.49f*(1f-smooth(.11f,.25f,p.jump)),both)
            }
        }
        glDisable(GL_BLEND)
        solid.frame(c,view)
        solid.set("light",key)
        solid.set("time",p.seconds)
        if(p.map<.87f) bodies(p,p.from,V.ZERO)
        if(p.to!=p.from) bodies(p,p.to,c.arrival)
        p.diversion?.let { bodies(p,it.previous,c.previousTarget) }
        if(p.jump>0f && !p.from.lunarTransfer(p.to)) {
            solid.set("mode",2)
            solid.set("destination",c.destination)
            solid.set("travel",p.jump)
            rock.draw(47)
        }
        glEnable(GL_BLEND)
        glDepthMask(false)
        glBlendFunc(GL_ONE,GL_ONE)
        dust.frame(c,view)
        dust.set("time",p.seconds)
        dust.set("focal",c.focal)
        particles(stars,0,.96f)
        if(p.map<.87f) clusters(p.from,V.ZERO)
        if(p.to!=p.from) clusters(p.to,c.arrival)
        p.diversion?.let { clusters(it.previous,c.previousTarget) }
        val sameSurface=displayWidth==outputWidth && displayHeight==outputHeight
        if(speed>.016f && sameSurface && dt>0f) {
            glBindVertexArray(0)
            streaks.frame(c,view)
            streaks.set("speed",speed)
            streaks.set("destination",c.destination)
            streaks.previous(lastCamera,prior)
            streaks.set("pixels",c.width*.5f,c.height*.5f)
            streaks.set("transfer",if(p.from!=p.to) 1 else 0)
            streaks.set("exposure",.017f/dt.coerceAtLeast(.007f))
            glDrawArraysInstanced(GL_TRIANGLES,0,6,2400)
        }
        glBindVertexArray(0)
        val continuous=dt>0f && lastWorld==p.from && sameSurface
        val shutter=if(p.inspection>.002f) {
            val sweep=(c.eye-lastCamera.eye).length/max(.006f,dt)
            max(smooth(.025f,.39f,p.speed),smooth(.49f,3.7f,sweep)*.68f)
        } else max(smooth(.025f,.39f,p.speed),smooth(.13f,.96f,abs(p.glide))*.39f)
        val moving=p.shift?.let { .67f*sin(it.t*PI.toFloat()) } ?: 0f
        val duration=if(continuous) max(shutter,moving)*.012f/max(.006f,dt) else 0f
        optics.develop(c,view,lastCamera,prior,duration,p)
        lastWorld=p.from
        displayWidth=outputWidth
        displayHeight=outputHeight
        view.copyInto(prior)
        lastCamera.eye=c.eye
        lastCamera.width=c.width
        lastCamera.height=c.height
        lastCamera.cx=c.cx
        lastCamera.cy=c.cy
        lastCamera.focal=c.focal
        val alpha=smooth(.84f,.994f,p.map)*smooth(.117f,.018f,p.landing)
        return if(field!=null && alpha>0f) field.markers(c,alpha) else null
    }
}
