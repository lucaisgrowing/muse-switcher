package org.museswitcher.android.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val AtelierPrimaryLight = Color(0xFF0064E0)
val AtelierPrimaryDark = Color(0xFF3B82F6)
val AtelierOnline = Color(0xFF0E9F6E)
val AtelierWarn = Color(0xFFC27803)
val AtelierDanger = Color(0xFFD92D4B)

private val LightColors = lightColorScheme(
    primary = AtelierPrimaryLight,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFE7F0FF),
    onPrimaryContainer = Color(0xFF003B8E),
    background = Color(0xFFF9F8F5),
    onBackground = Color(0xFF14171F),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF14171F),
    surfaceVariant = Color(0xFFF2F0EA),
    onSurfaceVariant = Color(0xFF4B5565),
    outline = Color(0xFFE2DDD2),
    error = AtelierDanger,
)

private val DarkColors = darkColorScheme(
    primary = AtelierPrimaryDark,
    onPrimary = Color.White,
    primaryContainer = Color(0xFF1B2B4B),
    onPrimaryContainer = Color(0xFFBFD7FF),
    background = Color(0xFF13151B),
    onBackground = Color(0xFFF2F4F8),
    surface = Color(0xFF191D26),
    onSurface = Color(0xFFF2F4F8),
    surfaceVariant = Color(0xFF1E222E),
    onSurfaceVariant = Color(0xFFB4BECE),
    outline = Color(0xFF2B3142),
    error = Color(0xFFFB7185),
)

@Composable
fun MuseAtelierTheme(
    darkModePref: String,
    content: @Composable () -> Unit,
) {
    val useDark = when (darkModePref) {
        "dark" -> true
        "light" -> false
        else -> isSystemInDarkTheme()
    }
    MaterialTheme(
        colorScheme = if (useDark) DarkColors else LightColors,
        content = content,
    )
}
