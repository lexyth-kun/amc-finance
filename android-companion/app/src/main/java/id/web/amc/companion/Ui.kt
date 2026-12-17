package id.web.amc.companion

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.LinearLayout
import android.widget.TextView
import androidx.annotation.ColorRes

/** Pembangun tampilan kecil; satu layar tidak membutuhkan pustaka UI tambahan. */
class Ui(private val c: Context) {
    fun dp(v: Int) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), c.resources.displayMetrics).toInt()
    fun color(@ColorRes id: Int) = c.getColor(id)

    fun text(value: String, size: Float = 15f, @ColorRes color: Int = R.color.text, bold: Boolean = false) = TextView(c).apply {
        text = value
        setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
        setTextColor(color(color))
        setLineSpacing(0f, 1.12f)
        if (bold) typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
    }

    fun column(vararg children: View) = LinearLayout(c).apply {
        orientation = LinearLayout.VERTICAL
        children.forEach { addView(it, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT)) }
    }

    fun row(vararg children: View) = LinearLayout(c).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        children.forEach(::addView)
    }

    fun shape(@ColorRes fill: Int, radius: Int, @ColorRes stroke: Int? = null) = GradientDrawable().apply {
        setColor(color(fill))
        cornerRadius = dp(radius).toFloat()
        if (stroke != null) setStroke(dp(1), color(stroke))
    }

    fun card(vararg children: View) = column(*children).apply {
        background = shape(R.color.surface, 20, R.color.line)
        setPadding(dp(16), dp(14), dp(16), dp(14))
    }

    fun button(label: String, primary: Boolean = true, onClick: () -> Unit) = text(label, 15f, if (primary) R.color.on_sky else R.color.accent, bold = true).apply {
        gravity = Gravity.CENTER
        minHeight = dp(48)
        setPadding(dp(18), dp(10), dp(18), dp(10))
        val fill = if (primary) shape(R.color.sky, 24) else shape(R.color.surface, 24, R.color.line)
        background = RippleDrawable(ColorStateList.valueOf(0x33000000), fill, null)
        isClickable = true
        isFocusable = true
        setOnClickListener { onClick() }
    }

    fun gap(height: Int) = View(c).apply { minimumHeight = dp(height) }

    fun <T : View> T.weight(): T = apply { layoutParams = LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f) }
    fun <T : View> T.margins(left: Int = 0, top: Int = 0, right: Int = 0, bottom: Int = 0): T = apply {
        val lp = (layoutParams as? LinearLayout.LayoutParams) ?: LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT)
        lp.setMargins(dp(left), dp(top), dp(right), dp(bottom))
        layoutParams = lp
    }
}
