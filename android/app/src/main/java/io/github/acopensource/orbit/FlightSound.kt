package io.github.acopensource.orbit

import android.app.NotificationManager
import android.content.Context
import android.media.*
import android.os.Process
import android.util.Log
import java.io.FileInputStream
import java.nio.ByteOrder
import java.nio.channels.FileChannel
import java.util.concurrent.Executors

internal class FlightSound(context:Context) {
    val receiver=Receiver()
    private val app=context.applicationContext
    private val worker=Executors.newSingleThreadExecutor { task -> Thread(task,"Orbit audio") }
    @Volatile private var pose:Pose?=null
    @Volatile private var dragging=false
    @Volatile private var cues=0
    @Volatile private var session=0
    private var enabled=false
    private var mixer:Score?=null

    fun sync(frame:Pose,changing:Boolean) {
        dragging=changing
        pose=frame
    }

    fun tick() { if(enabled) cues++ }

    fun setEnabled(value:Boolean) {
        if(enabled==value) return
        enabled=value
        val id=++session
        if(value) worker.execute {
            try { play(id) }
            catch (e:Exception) { Log.w("Orbit","Audio unavailable",e) }
        }
    }

    fun close() {
        setEnabled(false)
        worker.shutdown()
    }

    private fun samples(file:String)=app.assets.openFd(file).use { fd ->
        FileInputStream(fd.fileDescriptor).use {
            it.channel.map(FileChannel.MapMode.READ_ONLY,fd.startOffset,fd.length)
                .order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
        }
    }

    private class Focus:AudioManager.OnAudioFocusChangeListener {
        @Volatile var level=1f
        @Volatile var ended=false
        override fun onAudioFocusChange(focusChange:Int) {
            level=when(focusChange) {
                AudioManager.AUDIOFOCUS_GAIN -> 1f
                AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> .19f
                else -> 0f
            }
            if(focusChange==AudioManager.AUDIOFOCUS_LOSS) ended=true
        }
    }

    private fun play(id:Int) {
        val audio=app.getSystemService(AudioManager::class.java) ?: return
        val alerts=app.getSystemService(NotificationManager::class.java)
        fun audible()=audio.ringerMode==AudioManager.RINGER_MODE_NORMAL &&
            alerts?.currentInterruptionFilter==NotificationManager.INTERRUPTION_FILTER_ALL &&
            !audio.isStreamMute(AudioManager.STREAM_MUSIC) && audio.getStreamVolume(AudioManager.STREAM_MUSIC)>0
        var delay=32L
        while(id==session && (audio.isMusicActive || !audible())) {
            android.os.SystemClock.sleep(delay)
            delay=minOf(delay*2,512L)
        }
        if(id!=session) return
        val score=mixer ?: Score(samples("orbit.pcm"),samples("passage.pcm"),samples("reentry.pcm")).also { mixer=it }
        val attrs=AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME)
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build()
        val focus=Focus()
        val request=AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(attrs).setOnAudioFocusChangeListener(focus).build()
        if(id!=session || audio.requestAudioFocus(request)!=AudioManager.AUDIOFOCUS_REQUEST_GRANTED) return
        try {
            val channels=AudioFormat.CHANNEL_OUT_STEREO
            val pcm=AudioFormat.ENCODING_PCM_16BIT
            val bytes=AudioTrack.getMinBufferSize(SAMPLE_RATE,channels,pcm)
            if(bytes<=0) return
            val track=AudioTrack.Builder().setAudioAttributes(attrs).setAudioFormat(
                AudioFormat.Builder().setSampleRate(SAMPLE_RATE).setChannelMask(channels).setEncoding(pcm).build())
                .setBufferSizeInBytes(maxOf(5760,bytes)).setTransferMode(AudioTrack.MODE_STREAM).build()
            try {
                runCatching { Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO) }
                val chunk=ShortArray(480)
                var count=0
                var active=true
                val buffered=track.bufferSizeInFrames
                val stamp=AudioTimestamp()
                var written=0L
                score.latency=(buffered.toFloat()/SAMPLE_RATE).coerceIn(.035f,.18f)
                track.play()
                while(id==session && !focus.ended) {
                    if(++count%48==0) {
                        active=audible()
                        if((count<=192 || count%1056==0) && track.getTimestamp(stamp)) {
                            val queued=(written-stamp.framePosition).toInt().toFloat()/SAMPLE_RATE
                            val age=(System.nanoTime()-stamp.nanoTime)*1e-9f
                            val latency=queued-age
                            if(stamp.framePosition>0 && kotlin.math.abs(age)<.5f && latency in 0.01f..0.38f)
                                score.latency=mix(score.latency,latency,if(count==48) 1f else .5f)
                        }
                    }
                    score.render(chunk,pose,dragging,cues,if(active) focus.level else 0f)
                    receiver.process(chunk,buffered)
                    if(track.write(chunk,0,chunk.size)!=chunk.size) return
                    written+=chunk.size/2
                }
                receiver.tuning=-1f
                repeat(3) {
                    score.render(chunk,null,false,cues,0f)
                    receiver.process(chunk,buffered)
                    if(track.write(chunk,0,chunk.size)!=chunk.size) return
                }
                track.stop()
            } finally {
                receiver.reset()
                track.release()
            }
        } finally { audio.abandonAudioFocusRequest(request) }
    }
}
