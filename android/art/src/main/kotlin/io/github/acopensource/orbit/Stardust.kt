package io.github.acopensource.orbit

import kotlin.math.*
import kotlin.random.Random

internal object Stardust {
    private const val TAU = 6.2831853f

    private class Points(count: Int) {
        val values = FloatArray(count*9)
        var cursor = 0
        fun add(x:Float, y:Float, z:Float, r:Float, g:Float, b:Float, opacity:Float, size:Float, phase:Float) {
            val a = values
            a[cursor++]=x; a[cursor++]=y; a[cursor++]=z
            a[cursor++]=r; a[cursor++]=g; a[cursor++]=b
            a[cursor++]=opacity; a[cursor++]=size; a[cursor++]=phase
        }
    }

    fun stars(): FloatArray {
        val n = 17600
        val mesh = Points(n)
        val rand = Random(7075)
        repeat(n) { i ->
            val a = rand.nextFloat()*TAU
            val y = rand.nextFloat()*2f-1f
            val r = sqrt(1-y*y)
            val size = rand.nextFloat()
            val heat = rand.nextFloat()
            val giant = i%293==0
            mesh.add(50f*r*cos(a), y*50f, 50f*r*sin(a),
                .53f+heat*.62f,.71f+heat*.22f,1.36f-.62f*heat,
                if (giant) 1.23f else .26f+.72f*size,
                if (giant) .57f+size*.52f else .052f+.15f*size*size,if(giant) .96f else heat*.68f)
        }
        return mesh.values
    }

    fun rings(): FloatArray {
        val n = 18600
        val mesh = Points(n)
        val rand = Random(7)
        repeat(n) { i ->
            val a = rand.nextFloat()*TAU
            val r = when (i%11) {
                0 -> 1.21f+rand.nextFloat()*.061f
                1,2,3 -> 1.71f+rand.nextFloat()*.138f
                4 -> 1.972f + rand.nextFloat()*.01f
                else -> 1.38f+rand.nextFloat()*.25f
            }
            val y = (rand.nextFloat()-.5f)*if (i%23==0) .11f else .026f
            val u = rand.nextFloat()
            val t = rand.nextFloat()
            mesh.add(cos(a)*r,y,sin(a)*r,.49f+.43f*t,.68f+.18f*t,1.18f-.28f*t,
                .21f+.37f*u,.006f+u*u*u*.012f,t)
        }
        return mesh.values
    }

}

internal object Scenery {
    private class Solid(maxTriangles:Int) {
        private val values=FloatArray(maxTriangles*30)
        private var index=0
        private fun vertex(v:V,n:V,c:V,light:Float) {
            val a=values
            a[index++]=v.x; a[index++]=v.y; a[index++]=v.z
            a[index++]=n.x; a[index++]=n.y; a[index++]=n.z
            a[index++]=c.x; a[index++]=c.y; a[index++]=c.z
            a[index++]=light
        }
        fun face(a:V,b:V,c:V,color:V,e:Float=0f) {
            val raw=(b-a).cross(c-a)
            if(raw.length<1e-7f) return
            val n=raw.normalized()
            vertex(a,n,color,e); vertex(b,n,color,e); vertex(c,n,color,e)
        }
        fun quad(a:V,b:V,c:V,d:V,color:V,e:Float=0f) {
            face(a,b,c,color,e)
            face(a,c,d,color,e)
        }
        fun array()=values.copyOf(index)
    }

    fun rock(): FloatArray {
        val rand=Random(51)
        val n=13
        val rows=8
        val shape = Solid(rows*n*2)
        val grid= Array(rows+1) { row ->
            val phi = (row.toFloat()/rows-.5f)*PI.toFloat()
            Array(n) { i ->
                val t=(i+.13f*(row%2))*2*PI.toFloat()/n
                val r=cos(phi)*(.63f+rand.nextFloat()*.41f)
                val y=sin(phi)*(if(row==0 || row==rows) 1f else .68f+rand.nextFloat()*.31f)
                V(r*cos(t),y,r*sin(t)*.78f)
            }
        }
        repeat(rows) { row ->
            repeat(n) { i ->
                val j=(i+1)%n
                val v=.62f+rand.nextFloat()*.36f
                val hue=V(.58f,.56f,.59f)
                shape.quad(grid[row][i],grid[row+1][i],grid[row+1][j],grid[row][j],hue*v)
            }
        }
        return shape.array()
    }
}
