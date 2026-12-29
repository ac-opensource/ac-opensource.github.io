package io.github.acopensource.orbit

import kotlin.math.*

internal class ReaderOrbit {
    var longitude=0f
    var latitude=0f
    var range=0f
    var slope=0f
    var horizon=0f
    var offset=0f
    var lens=0f

    fun follow(p:Pose) {
        val side=p.glide
        val fold=p.fold
        val route=p.travel+.69f*max(0f,p.passage-1f)
        val along=route*1.59f
        val time=p.seconds
        val turn=sin(along*.71f+time*.021f)
        val rise=sin(along+time*.057f)
        val across=cos(along*.78f+time*.031f)
        val tide=sin(.058f*time)
        val ahead=sin(along*.61f)
        val deep=sin(along*.85f)
        val height=sin(along*1.14f+.097f*time)
        val end=p.read*p.read
        when(p.world) {
            World.Work -> {
                longitude=-.95f+.63f*ahead+.21f*turn-.46f*end
                latitude=-.595f+.23f*deep+.048f*tide+.043f*side
                range=1.54f+.37f*fold+.36f*rise-.103f*abs(side)
                slope=.386f+.47f*ahead+.046f*tide-.108f*side
                horizon=.172f+.231f*fold+.175f*height*fold
                offset=.146f*across-.189f*deep
                lens=1.085f+.24f*deep
            }
            World.Logs -> {
                longitude=.914f+.58f*ahead+.35f*turn+.75f*p.read
                latitude=.038f+.33f*deep+.105f*tide-.07f*side
                range=1.306f+.175f*rise+.088f*end+.083f*fold
                slope=-.31f+.54f*deep+.048f*tide+.076f*side
                horizon=.187f+.257f*fold+.172f*height*fold
                offset=.162f*across+.21f*ahead
                lens=1.048f+.174f*deep
            }
            World.About -> {
                longitude=.10f+.89f*ahead+.244f*turn+.813f*p.read
                latitude=.025f+.55f*deep+.073f*tide+.04f*side
                range=1.303f+.16f*rise+.31f*end
                slope=.39f-.722f*ahead+.061f*tide-.076f*side
                horizon=.195f+.263f*fold+.138f*height*fold
                offset=.125f*across-.186f*ahead
                lens=1.20f+.14f*rise
            }
            World.Resume -> {
                longitude=2.086f-.63f*ahead+.062f*tide+.5f*end
                latitude=-1.04f+.294f*deep-.037f*tide+.16f*end
                range=1.305f+.102f*rise+.248f*fold+.092f*end
                slope=-.23f+.469f*deep+.044f*tide+.08f*side
                horizon=.243f+.22f*fold+.198f*height*fold
                offset=.046f*across+.115f*ahead
                lens=1.18f-.18f*deep
            }
            World.Contact -> {
                longitude=-.157f-.44f*ahead+.084f*tide+.34f*end+.49f*p.tune
                latitude=.042f+.086f*deep+.035f*tide+.12f*end
                range=3.04f+.13f*rise-.224f*end
                slope=.18f+.364f*deep+.067f*side
                horizon=.244f+.276f*fold+.122f*height*fold
                offset=.145f*across-.187f*deep-.117f*p.tune
                lens=1.26f+.15f*rise
            }
        }
        val look=p.vista.y*p.fold
        horizon=mix(horizon,.446f,look*.57f)+p.vista.x*p.fold*.58f
        range+=look*when(p.world) {
            World.Work -> .21f
            World.Resume -> .048f
            World.Contact -> .18f
            else -> .087f
        }
        lens*=1f+.059f*look
        slope+=.077f*look*across
        val gaze=p.gaze
        if(gaze.z>0f) {
            val size=if(p.world==World.Contact) .52f else 1f
            longitude+=gaze.x*.94f*size
            latitude=(latitude-.491f*size*gaze.y).coerceIn(-1.375f,1.375f)
            horizon=mix(horizon,.404f+.201f*gaze.y,.81f*gaze.z)
            offset=mix(offset,.125f*gaze.x,.76f*gaze.z)
            slope-=.197f*gaze.x
            lens+=.104f*gaze.z
            range+=(.195f+.176f*gaze.y)*gaze.z
        }
        p.shift?.let { move ->
            val a=move.start
            val t=smooth(0f,1f,move.t)
            val transit=4f*t*(1f-t)
            longitude=mix(a.longitude,longitude,t)
            latitude=mix(a.latitude,latitude,t)
            range=mix(a.range,range,t)+.085f*transit
            slope=mix(a.slope,slope,t)
            horizon=mix(a.horizon,horizon,t)
            offset=mix(a.offset,offset,t)
            lens=mix(a.lens,lens,t)-transit*.129f
        }
    }
}
