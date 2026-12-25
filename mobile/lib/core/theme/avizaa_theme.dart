import 'package:material_ui/material_ui.dart';

/// Avizaa DPP design tokens (Nordic Petrol + Emerald + Warm Stone) matching the Web frontend.
class AvizaaColors {
  AvizaaColors._();

  static const Color petrolDark = Color(0xFF0B2532);
  static const Color petrolMid = Color(0xFF123B4B);
  static const Color emerald = Color(0xFF159A73);
  static const Color emeraldBright = Color(0xFF2CC896);
  static const Color emeraldSoft = Color(0xFFE4F7F0);
  static const Color warmStone = Color(0xFFF4F1EA);
  static const Color surface = Color(0xFFFFFFFF);
  static const Color surfaceAlt = Color(0xFFEEECE5);
  static const Color textPrimary = Color(0xFF13242C);
  static const Color textSecondary = Color(0xFF4A5D66);
  static const Color textMuted = Color(0xFF6B7D85);
  static const Color border = Color(0xFFDCD8CE);
  static const Color cobalt = Color(0xFF1D62B8);
  static const Color cobaltSoft = Color(0xFFE8F1FC);
  static const Color gold = Color(0xFFB7791F);
  static const Color goldSoft = Color(0xFFFEF6E4);
  static const Color danger = Color(0xFFC53030);
  static const Color dangerSoft = Color(0xFFFDECEC);
}

ThemeData buildAvizaaTheme() {
  final colorScheme = ColorScheme.fromSeed(
    seedColor: AvizaaColors.emerald,
    primary: AvizaaColors.petrolDark,
    secondary: AvizaaColors.emerald,
    surface: AvizaaColors.surface,
    error: AvizaaColors.danger,
  );

  return ThemeData(
    useMaterial3: true,
    colorScheme: colorScheme,
    scaffoldBackgroundColor: AvizaaColors.warmStone,
    appBarTheme: const AppBarTheme(
      backgroundColor: AvizaaColors.petrolDark,
      foregroundColor: Colors.white,
      elevation: 0,
      centerTitle: false,
      titleTextStyle: TextStyle(
        fontSize: 18,
        fontWeight: FontWeight.w700,
        letterSpacing: -0.3,
        color: Colors.white,
      ),
    ),
    cardTheme: CardThemeData(
      color: AvizaaColors.surface,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: const BorderSide(color: AvizaaColors.border),
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: AvizaaColors.petrolDark,
      indicatorColor: AvizaaColors.emerald.withValues(alpha: 0.28),
      labelTextStyle: WidgetStateProperty.resolveWith((states) {
        final selected = states.contains(WidgetState.selected);
        return TextStyle(
          fontSize: 12,
          fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
          color: selected ? AvizaaColors.emeraldBright : Colors.white70,
        );
      }),
      iconTheme: WidgetStateProperty.resolveWith((states) {
        final selected = states.contains(WidgetState.selected);
        return IconThemeData(
          color: selected ? AvizaaColors.emeraldBright : Colors.white70,
        );
      }),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: AvizaaColors.emerald,
        foregroundColor: Colors.white,
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 13),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: AvizaaColors.surface,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(10),
        borderSide: const BorderSide(color: AvizaaColors.border),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(10),
        borderSide: const BorderSide(color: AvizaaColors.border),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(10),
        borderSide: const BorderSide(color: AvizaaColors.emerald, width: 1.8),
      ),
    ),
  );
}
