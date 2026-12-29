package io.github.acopensource.orbit

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.Rect
import android.graphics.Shader
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewTreeObserver
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.min
import kotlin.math.sin

private const val TURN = 6.2831853f

private class InstrumentClock(private val view: View, enabled: Boolean) :
    View.OnAttachStateChangeListener, ViewTreeObserver.OnPreDrawListener {
    private val bounds = Rect()
    private var observer: ViewTreeObserver? = null
    var live=false
    private var pending=false
    private val frame=Runnable {
        pending=false
        view.invalidate()
    }
    var enabled = enabled
        set(value) {
            if (field == value) return
            field = value
            if (value && view.isAttachedToWindow) onViewAttachedToWindow(view) else onViewDetachedFromWindow(view)
            view.invalidate()
        }

    init {
        view.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        view.addOnAttachStateChangeListener(this)
    }

    override fun onViewAttachedToWindow(v: View) {
        if (!enabled || observer != null) return
        observer = v.viewTreeObserver.also { it.addOnPreDrawListener(this) }
    }

    override fun onViewDetachedFromWindow(v: View) {
        observer?.takeIf { it.isAlive }?.removeOnPreDrawListener(this)
        observer = null
        view.removeCallbacks(frame)
        pending=false
    }

    override fun onPreDraw(): Boolean {
        if (!enabled || !view.isAttachedToWindow || view.windowVisibility != View.VISIBLE) return true
        var ancestor: View? = view
        while (ancestor != null) {
            if (ancestor.visibility != View.VISIBLE || ancestor.alpha <= 0f) return true
            ancestor = ancestor.parent as? View
        }
        if (!pending && view.getGlobalVisibleRect(bounds)) {
            pending=true
            if(live) view.postOnAnimation(frame) else view.postDelayed(frame,20L)
        }
        return true
    }

    fun time() = if (enabled) view.drawingTime else 0L
}

private fun glow(rgb: Int) = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    shader = RadialGradient(0f, 0f, 1f,
        intArrayOf(rgb or 0xFF000000.toInt(), rgb or 0x67000000, rgb or 0x16000000, rgb),
        floatArrayOf(0f, .23f, .62f, 1f), Shader.TileMode.CLAMP)
}

private fun Canvas.halo(paint: Paint, x: Float, y: Float, rx: Float, ry: Float, alpha: Int) {
    val saved = save()
    translate(x, y)
    scale(rx, ry)
    paint.alpha = alpha
    drawCircle(0f, 0f, 1f, paint)
    restoreToCount(saved)
}

private fun Paint.ink(argb: Int, width: Float = 0f) {
    color = argb
    style = if (width > 0f) Paint.Style.STROKE else Paint.Style.FILL
    strokeWidth = width
}

internal class RadioScope(context: Context, motion: Boolean, val receiver: Receiver) : View(context) {
    private val clock = InstrumentClock(this, motion)
    var motion: Boolean
        get() = clock.enabled
        set(value) {
            if (!value) {
                if (dragging) parent?.requestDisallowInterceptTouchEvent(false)
                releaseTone()
                dragging = false
                released = 0L
            }
            clock.enabled = value
        }

    private val dp = resources.displayMetrics.density
    private val pen = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeJoin = Paint.Join.ROUND }
    private val amber = glow(0xFF8C20)
    private val beam = Path()
    private val far = Path()
    private val near = Path()
    private var samples = 0
    private val slop = ViewConfiguration.get(context).scaledTouchSlop
    private var downX = 0f
    private var downY = 0f
    private var dragX = .5f
    private var dragging = false
    private var tap = false
    private var released = 0L
    private var left = FloatArray(0)
    private var right = FloatArray(0)
    private var lastSample = 0L
    private val release = Runnable { receiver.tuning = -1f }

    init {
        isSoundEffectsEnabled = false
        isClickable = motion
        isFocusable = motion
        if (motion) {
            importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES
            contentDescription = "Tune the soundtrack"
        }
    }

    private fun releaseTone() {
        removeCallbacks(release)
        release.run()
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (!motion || width == 0) return false
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                downX = event.x
                downY = event.y
                tap = true
            }
            MotionEvent.ACTION_MOVE -> {
                val dx = abs(event.x - downX)
                val dy = abs(event.y - downY)
                if (tap && (dx > slop || dy > slop)) {
                    tap = false
                    if (dx > dy) {
                        dragging = true
                        clock.live=true
                        invalidate()
                        parent?.requestDisallowInterceptTouchEvent(true)
                    }
                }
                if (dragging) {
                    removeCallbacks(release)
                    dragX = (event.x / width).coerceIn(.04f, .96f)
                    receiver.tuning = dragX
                }
            }
            MotionEvent.ACTION_CANCEL, MotionEvent.ACTION_UP -> {
                if (dragging) {
                    dragging = false
                    clock.live=false
                    releaseTone()
                    released = SystemClock.uptimeMillis()
                    parent?.requestDisallowInterceptTouchEvent(false)
                } else if (tap && event.actionMasked == MotionEvent.ACTION_UP) {
                    dragX = (event.x / width).coerceIn(.04f, .96f)
                    performClick()
                }
                tap = false
            }
        }
        return true
    }

    override fun performClick(): Boolean {
        if (!motion) return super.performClick()
        super.performClick()
        removeCallbacks(release)
        receiver.tuning = dragX
        postDelayed(release, 220)
        released = SystemClock.uptimeMillis()
        return true
    }

    override fun onDetachedFromWindow() {
        releaseTone()
        dragging = false
        released = 0L
        super.onDetachedFromWindow()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        val span = w / dp
        samples = (span * 1.3f).toInt().coerceIn(180, 720)
        left = FloatArray(samples + 1)
        right = FloatArray(samples + 1)
        lastSample = 0L
    }

    override fun onDraw(canvas: Canvas) {
        if (samples == 0) return
        val saved = canvas.save()
        canvas.scale(dp, dp)
        val w = width / dp
        val h = height / dp
        val mid = h * .5f
        val now = clock.time()
        val phase = (now % 120000L) * (TURN / 120000f)
        val blend = if (lastSample == 0L) 1f else 1f - exp(-(now - lastSample).coerceAtLeast(0) / 74f)
        receiver.read(left, right, blend)
        lastSample = now
        val release = ((now - released) / 860f).coerceIn(0f, 1f)
        val touch = when {
            dragging -> 1f
            released == 0L -> 0f
            else -> 1f - release * release * (3f - 2f * release)
        }
        val sweep = .5f + .455f * sin(phase * 19f + .37f)
        val cursor = sweep + touch * (dragX - sweep)
        val cx = cursor * w
        val center = .48f + .075f * sin(phase * 23f)
        val focus = center + touch * (dragX - center)
        canvas.halo(amber, w * focus, mid, w * .54f, mid, 31)
        canvas.halo(amber, cx, mid, 31f, mid, (19 + touch * 42).toInt())
        if(touch>0f) canvas.halo(amber, cx, mid, 3f, mid, (touch * 133).toInt())

        beam.rewind()
        far.rewind()
        near.rewind()
        var cy = mid
        var last = mid
        fun amplitude(value: Float) = value / (530f + .84f * abs(value))
        for (i in 0..samples) {
            val u = i.toFloat() / samples
            val x = w * u
            val a = u - focus
            val fade = smooth(0f,.23f,min(u,1f-u))
            val height = h * fade * (.124f + (.15f+.11f*touch) * exp(-a * a * 34f))
            val y = mid - height * amplitude((left[i] + right[i]) * .5f)
            val y1 = mid - height * .70f * amplitude(left[i])
            val y2 = mid - height * .70f * amplitude(right[i])
            if (i == 0) {
                beam.moveTo(x, y)
                near.moveTo(x, y1)
                far.moveTo(x, y2)
            } else {
                beam.lineTo(x, y)
                near.lineTo(x, y1)
                far.lineTo(x, y2)
            }
            val t = cursor * samples - i + 1f
            if (t in 0f..1f) cy = last + (y - last) * t
            last = y
        }
        pen.ink(0x5AF36D2D, .8f)
        canvas.drawPath(far, pen)
        pen.ink(0x91FF9E3A.toInt(), .94f)
        canvas.drawPath(near, pen)
        pen.ink(0x18FF7418, 7f)
        canvas.drawPath(beam, pen)
        pen.ink(0x4AFF8924, 3f)
        canvas.drawPath(beam, pen)
        pen.ink(0xFFFFD79B.toInt(), 1.07f)
        canvas.drawPath(beam, pen)
        if(touch>0f) {
            pen.ink(0xD6FFBD64.toInt(), .8f)
            pen.alpha=(177*touch).toInt()
            canvas.drawLine(cx, cy-mid*.64f, cx, cy+mid*.64f, pen)
        }
        canvas.halo(amber, cx, cy, 19f, 17f, 245)
        pen.ink(0xFFFFE59E.toInt(), .7f)
        canvas.drawCircle(cx, cy, 4.7f + 1.4f * touch, pen)
        pen.ink(0xFFFFF9DE.toInt())
        canvas.drawCircle(cx, cy, 2.35f, pen)
        canvas.restoreToCount(saved)
    }
}


