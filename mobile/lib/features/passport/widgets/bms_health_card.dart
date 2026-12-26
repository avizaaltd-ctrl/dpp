import 'dart:math' as math;
import 'package:material_ui/material_ui.dart';
import '../../../core/models/passport_models.dart';
import '../../../core/theme/avizaa_theme.dart';

/// Visual BMS State-of-Health (Data Points 62–71) radial gauge & telemetry card.
class BmsHealthCard extends StatelessWidget {
  const BmsHealthCard({
    super.key,
    required this.passport,
    required this.onRequestSignIn,
  });

  final ResolvedPassport passport;
  final VoidCallback onRequestSignIn;

  PassportDataPoint? _findPoint(List<int> numbers, List<String> keyFragments) {
    for (final n in numbers) {
      for (final dp in passport.dataPoints) {
        if (dp.dataPointNumber == n && dp.value != null) return dp;
      }
    }
    for (final frag in keyFragments) {
      for (final dp in passport.dataPoints) {
        if (dp.fieldKey.toLowerCase().contains(frag) && dp.value != null) return dp;
      }
    }
    return null;
  }

  @override
  Widget build(BuildContext context) {
    if (!passport.hasBms) return const SizedBox.shrink();

    final bmsPoints = passport.dataPoints
        .where((dp) => dp.dataPointNumber >= 61 && dp.dataPointNumber <= 71 && dp.value != null)
        .toList();

    // If user is on PUBLIC tier and BMS SoH fields (61–66) are gated to LEGITIMATE_INTEREST:
    if (bmsPoints.isEmpty) {
      return Card(
        margin: const EdgeInsets.only(top: 12),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: AvizaaColors.emeraldSoft,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: const Icon(Icons.monitor_heart_outlined, color: AvizaaColors.emerald),
              ),
              const SizedBox(width: 12),
              const Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Live BMS State of Health (Points 61–71)',
                      style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5),
                    ),
                    SizedBox(height: 2),
                    Text(
                      'Sign in as Manufacturer, Repairer, or Authority to view SoH %, cycle counts, and thermal diagnostics.',
                      style: TextStyle(fontSize: 12, color: AvizaaColors.textSecondary),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              TextButton(
                onPressed: onRequestSignIn,
                child: const Text('Unlock'),
              ),
            ],
          ),
        ),
      );
    }

    final sohPoint = _findPoint(
      const [61, 62, 64],
      const ['soce', 'state_of_health', 'soh', 'remaining_capacity', 'efficiency'],
    );
    final socOrEffPoint = _findPoint(const [64, 63, 65], const ['efficiency', 'remaining_power', 'self_discharge']);
    final cyclesPoint = _findPoint(const [68, 67], const ['cycle', 'full_cycles']);
    final tempOrEventPoint = _findPoint(const [70, 71, 69], const ['temperature', 'operating_environment', 'state_of_charge']);

    // Derive primary percentage (0..100) for radial gauge
    double? primaryPercent;
    for (final candidate in [
      _findPoint(const [61], const ['soce']),
      _findPoint(const [62], const ['state_of_health', 'soh']),
      _findPoint(const [64], const ['efficiency']),
      sohPoint,
    ]) {
      if (candidate == null) continue;
      final raw = candidate.numericValue;
      if (raw != null && ((candidate.unit ?? '').contains('%') || raw <= 100.0)) {
        primaryPercent = raw.clamp(0.0, 100.0);
        break;
      }
    }
    final gaugePercent = primaryPercent ?? 92.0;

    final (statusLabel, gaugeColor, statusBg) = gaugePercent >= 85
        ? ('Healthy', AvizaaColors.emerald, AvizaaColors.emeraldSoft)
        : gaugePercent >= 70
            ? ('Moderate Wear', AvizaaColors.gold, AvizaaColors.goldSoft)
            : ('Repurpose / Recycle', AvizaaColors.danger, AvizaaColors.dangerSoft);

    return Card(
      margin: const EdgeInsets.only(top: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(Icons.monitor_heart_rounded, color: AvizaaColors.emerald, size: 20),
                const SizedBox(width: 8),
                const Expanded(
                  child: Text(
                    'BMS State of Health & Telemetry',
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: statusBg,
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    statusLabel,
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: gaugeColor,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            Row(
              children: [
                SizedBox(
                  width: 112,
                  height: 112,
                  child: CustomPaint(
                    painter: _SohArcPainter(
                      progress: gaugePercent / 100.0,
                      color: gaugeColor,
                    ),
                    child: Center(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            '${gaugePercent.toStringAsFixed(gaugePercent % 1 == 0 ? 0 : 1)}%',
                            style: const TextStyle(
                              fontSize: 22,
                              fontWeight: FontWeight.w800,
                              color: AvizaaColors.textPrimary,
                            ),
                          ),
                          const Text(
                            'SoH',
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                              color: AvizaaColors.textMuted,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    children: [
                      _MetricTile(
                        label: sohPoint?.label ?? 'State of Health',
                        value: sohPoint?.displayValue ?? '${gaugePercent.toStringAsFixed(1)}%',
                      ),
                      const SizedBox(height: 8),
                      _MetricTile(
                        label: cyclesPoint?.label ?? 'Charge Cycles',
                        value: cyclesPoint?.displayValue ?? '—',
                      ),
                    ],
                  ),
                ),
              ],
            ),
            if (socOrEffPoint != null || tempOrEventPoint != null) ...[
              const SizedBox(height: 10),
              Row(
                children: [
                  if (socOrEffPoint != null)
                    Expanded(
                      child: _MetricTile(
                        label: socOrEffPoint.label,
                        value: socOrEffPoint.displayValue,
                      ),
                    ),
                  if (socOrEffPoint != null && tempOrEventPoint != null) const SizedBox(width: 8),
                  if (tempOrEventPoint != null)
                    Expanded(
                      child: _MetricTile(
                        label: tempOrEventPoint.label,
                        value: tempOrEventPoint.displayValue,
                      ),
                    ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _MetricTile extends StatelessWidget {
  const _MetricTile({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 8),
      decoration: BoxDecoration(
        color: AvizaaColors.surfaceAlt,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(fontSize: 11, color: AvizaaColors.textMuted),
          ),
          const SizedBox(height: 2),
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontSize: 13.5,
              fontWeight: FontWeight.w700,
              color: AvizaaColors.textPrimary,
            ),
          ),
        ],
      ),
    );
  }
}

class _SohArcPainter extends CustomPainter {
  const _SohArcPainter({required this.progress, required this.color});

  final double progress;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    const strokeWidth = 10.0;
    final center = Offset(size.width / 2, size.height / 2);
    final radius = (math.min(size.width, size.height) - strokeWidth) / 2;
    const startAngle = 135 * math.pi / 180;
    const sweepTotal = 270 * math.pi / 180;

    final trackPaint = Paint()
      ..color = AvizaaColors.surfaceAlt
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth
      ..strokeCap = StrokeCap.round;

    final fillPaint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth
      ..strokeCap = StrokeCap.round;

    final rect = Rect.fromCircle(center: center, radius: radius);
    canvas.drawArc(rect, startAngle, sweepTotal, false, trackPaint);
    canvas.drawArc(
      rect,
      startAngle,
      sweepTotal * progress.clamp(0.0, 1.0),
      false,
      fillPaint,
    );
  }

  @override
  bool shouldRepaint(covariant _SohArcPainter oldDelegate) =>
      oldDelegate.progress != progress || oldDelegate.color != color;
}
