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
    primaryContainer = Color(0xFFE6F0FF),
    onPrimaryContainer = Color(0xFF003B8E),
    secondary = Color(0xFF4B5565),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFE6F0FF),
    onSecondaryContainer = Color(0xFF0047A8),
    tertiary = AtelierOnline,
    background = Color(0xFFF6F4EF),
    onBackground = Color(0xFF14171F),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF14171F),
    surfaceVariant = Color(0xFFEFEDE6),
    onSurfaceVariant = Color(0xFF5A6475),
    surfaceContainerLowest = Color(0xFFFFFFFF),
    surfaceContainerLow = Color(0xFFFAF9F6),
    surfaceContainer = Color(0xFFF6F4EF),
    surfaceContainerHigh = Color(0xFFFFFFFF),
    surfaceContainerHighest = Color(0xFFEFEDE6),
    outline = Color(0xFFE4E0D6),
    outlineVariant = Color(0xFFECE8DF),
    error = AtelierDanger,
)

private val DarkColors = darkColorScheme(
    primary = AtelierPrimaryDark,
    onPrimary = Color.White,
    primaryContainer = Color(0xFF1A2B4C),
    onPrimaryContainer = Color(0xFFBFD7FF),
    secondary = Color(0xFF94A3B8),
    onSecondary = Color(0xFF0F172A),
    secondaryContainer = Color(0xFF1A2B4C),
    onSecondaryContainer = Color(0xFF93C5FD),
    tertiary = Color(0xFF34D399),
    background = Color(0xFF11141B),
    onBackground = Color(0xFFF2F4F8),
    surface = Color(0xFF191E29),
    onSurface = Color(0xFFF2F4F8),
    surfaceVariant = Color(0xFF202635),
    onSurfaceVariant = Color(0xFF9BA6BA),
    surfaceContainerLowest = Color(0xFF11141B),
    surfaceContainerLow = Color(0xFF151922),
    surfaceContainer = Color(0xFF191E29),
    surfaceContainerHigh = Color(0xFF1E2432),
    surfaceContainerHighest = Color(0xFF252C3D),
    outline = Color(0xFF2B3245),
    outlineVariant = Color(0xFF23293A),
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
