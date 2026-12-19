package net.lablo.player

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.util.AttributeSet
import android.view.View
import androidx.media3.common.text.Cue

/**
 * Picture subtitles (DVB, PGS: Media3's bitmap cues; RELAY step 101f part 2), drawn by the shell: the
 * page gets only text cues. The view lies exactly over the player's SurfaceView ([ShellPlayer] gives
 * both the same place) and under the page, so the page's bars and menus cover it as they cover the
 * picture. Each cue goes where [PlayerRules.pictureCueRect] puts it, as in Media3's own subtitle view
 * (`media3-ui` is not taken for this alone).
 */
internal class PictureCueView @JvmOverloads constructor(context: Context, attrs: AttributeSet? = null) : View(context, attrs) {
    private var cues: List<Cue> = emptyList()
    private val paint = Paint(Paint.FILTER_BITMAP_FLAG)
    private val box = Rect()

    /** The picture cues on screen now, replacing those before. */
    fun show(pictures: List<Cue>) {
        if (pictures.isEmpty() && cues.isEmpty()) return
        cues = pictures
        invalidate()
    }

    fun clear() = show(emptyList())

    override fun onDraw(canvas: Canvas) {
        for (cue in cues) {
            val bitmap = cue.bitmap ?: continue
            val at = PlayerRules.pictureCueRect(
                cue.position, cue.positionAnchor, cue.line, cue.lineAnchor, cue.size, cue.bitmapHeight,
                bitmap.width, bitmap.height, width, height,
            ) ?: continue
            box.set(at[0], at[1], at[0] + at[2], at[1] + at[3])
            canvas.drawBitmap(bitmap, null, box, paint)
        }
    }
}
