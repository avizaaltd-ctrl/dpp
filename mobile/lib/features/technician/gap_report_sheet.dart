import 'dart:io';
import 'package:material_ui/material_ui.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import '../../core/api/dpp_api_client.dart';
import '../../core/models/passport_models.dart';
import '../../core/theme/avizaa_theme.dart';

/// Mobile Compliance Gap Report viewer with native PDF & CSV EU Readiness Audit Report export.
class GapReportSheet extends StatefulWidget {
  const GapReportSheet({
    super.key,
    required this.apiClient,
    required this.passportId,
    required this.modelName,
  });

  final DppApiClient apiClient;
  final String passportId;
  final String modelName;

  @override
  State<GapReportSheet> createState() => _GapReportSheetState();
}

class _GapReportSheetState extends State<GapReportSheet> {
  ComplianceGapReport? _report;
  bool _loading = true;
  String? _exportingFormat;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadReport();
  }

  Future<void> _loadReport() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final report = await widget.apiClient.getComplianceGapReport(widget.passportId);
      if (mounted) setState(() => _report = report);
    } catch (err) {
      if (mounted) setState(() => _error = err.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _exportAndShare(String format) async {
    setState(() {
      _exportingFormat = format;
      _error = null;
    });
    try {
      final exported = await widget.apiClient.exportComplianceGapReport(
        widget.passportId,
        format: format,
      );
      final tempDir = await getTemporaryDirectory();
      final outFile = File('${tempDir.path}${Platform.pathSeparator}${exported.filename}');
      await outFile.writeAsBytes(exported.bytes, flush: true);

      await SharePlus.instance.share(
        ShareParams(
          files: [XFile(outFile.path, mimeType: exported.mimeType, name: exported.filename)],
          subject: 'Avizaa EU Battery Passport Readiness Report — ${widget.modelName}',
          text: 'EU Regulation 2023/1542 Feb 2027 Compliance Gap Report (${format.toUpperCase()}).',
        ),
      );
    } catch (err) {
      if (mounted) setState(() => _error = err.toString());
    } finally {
      if (mounted) setState(() => _exportingFormat = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final report = _report;
    return SafeArea(
      child: SizedBox(
        height: MediaQuery.of(context).size.height * 0.85,
        child: Column(
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
              decoration: const BoxDecoration(
                color: AvizaaColors.petrolDark,
                borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
              ),
              child: Row(
                children: [
                  const Icon(Icons.fact_check_rounded, color: AvizaaColors.emeraldBright),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'EU Feb 2027 Compliance Gap Report',
                          style: TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 15),
                        ),
                        Text(
                          widget.modelName,
                          style: const TextStyle(color: Colors.white70, fontSize: 12),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close, color: Colors.white),
                  ),
                ],
              ),
            ),
            Expanded(
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : _error != null && report == null
                      ? Padding(
                          padding: const EdgeInsets.all(20),
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              const Icon(Icons.error_outline, color: AvizaaColors.danger, size: 42),
                              const SizedBox(height: 10),
                              Text(_error!, textAlign: TextAlign.center),
                              const SizedBox(height: 12),
                              ElevatedButton(onPressed: _loadReport, child: const Text('Retry')),
                            ],
                          ),
                        )
                      : ListView(
                          padding: const EdgeInsets.all(16),
                          children: [
                            if (_error != null)
                              Container(
                                padding: const EdgeInsets.all(10),
                                margin: const EdgeInsets.only(bottom: 12),
                                decoration: BoxDecoration(
                                  color: AvizaaColors.dangerSoft,
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: Text(_error!, style: const TextStyle(color: AvizaaColors.danger, fontSize: 12.5)),
                              ),
                            Card(
                              child: Padding(
                                padding: const EdgeInsets.all(16),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        Expanded(
                                          child: Text(
                                            '${report!.readinessScorePercent.toStringAsFixed(0)}% Ready',
                                            style: const TextStyle(
                                              fontSize: 24,
                                              fontWeight: FontWeight.w800,
                                              color: AvizaaColors.petrolDark,
                                            ),
                                          ),
                                        ),
                                        Container(
                                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                                          decoration: BoxDecoration(
                                            color: report.compliantForFeb2027
                                                ? AvizaaColors.emeraldSoft
                                                : AvizaaColors.goldSoft,
                                            borderRadius: BorderRadius.circular(999),
                                          ),
                                          child: Text(
                                            report.compliantForFeb2027 ? 'Feb 2027 Compliant' : 'Action Required',
                                            style: TextStyle(
                                              fontSize: 11.5,
                                              fontWeight: FontWeight.w700,
                                              color: report.compliantForFeb2027
                                                  ? AvizaaColors.emerald
                                                  : AvizaaColors.gold,
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 8),
                                    LinearProgressIndicator(
                                      value: (report.readinessScorePercent / 100.0).clamp(0.0, 1.0),
                                      minHeight: 8,
                                      borderRadius: BorderRadius.circular(999),
                                      backgroundColor: AvizaaColors.surfaceAlt,
                                      color: report.compliantForFeb2027
                                          ? AvizaaColors.emerald
                                          : AvizaaColors.gold,
                                    ),
                                    const SizedBox(height: 12),
                                    Row(
                                      children: [
                                        _KpiChip(label: 'Populated', value: '${report.populatedRequiredCount}/${report.requiredCount}'),
                                        const SizedBox(width: 8),
                                        _KpiChip(label: 'Missing', value: '${report.missingMandatoryCount}'),
                                        const SizedBox(width: 8),
                                        _KpiChip(label: 'BMS Gaps', value: '${report.missingBmsCount}'),
                                        const SizedBox(width: 8),
                                        _KpiChip(label: 'Dormant', value: '${report.dormantFeb2027Count}'),
                                      ],
                                    ),
                                    const SizedBox(height: 14),
                                    Row(
                                      children: [
                                        Expanded(
                                          child: ElevatedButton.icon(
                                            onPressed: _exportingFormat != null
                                                ? null
                                                : () => _exportAndShare('pdf'),
                                            icon: const Icon(Icons.picture_as_pdf_rounded, size: 18),
                                            label: Text(
                                              _exportingFormat == 'pdf' ? 'Exporting…' : 'Export PDF',
                                            ),
                                          ),
                                        ),
                                        const SizedBox(width: 10),
                                        Expanded(
                                          child: OutlinedButton.icon(
                                            onPressed: _exportingFormat != null
                                                ? null
                                                : () => _exportAndShare('csv'),
                                            icon: const Icon(Icons.table_chart_rounded, size: 18),
                                            label: Text(
                                              _exportingFormat == 'csv' ? 'Exporting…' : 'Export CSV',
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                            ),
                            if (report.missingBmsFields.isNotEmpty) ...[
                              const SizedBox(height: 14),
                              Text(
                                'Missing Mandatory BMS Fields (${report.missingBmsFields.length})',
                                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                              ),
                              const SizedBox(height: 8),
                              ...report.missingBmsFields.map((item) => _GapRowCard(item: item)),
                            ],
                            if (report.missingMandatory.isNotEmpty) ...[
                              const SizedBox(height: 14),
                              Text(
                                'Missing Mandatory Fields (${report.missingMandatory.length})',
                                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                              ),
                              const SizedBox(height: 8),
                              ...report.missingMandatory.map((item) => _GapRowCard(item: item)),
                            ],
                            if (report.missingMandatory.isEmpty && report.missingBmsFields.isEmpty) ...[
                              const SizedBox(height: 16),
                              const Card(
                                color: AvizaaColors.emeraldSoft,
                                child: ListTile(
                                  leading: Icon(Icons.verified_rounded, color: AvizaaColors.emerald),
                                  title: Text('Zero Compliance Gaps', style: TextStyle(fontWeight: FontWeight.w700)),
                                  subtitle: Text('All mandatory Feb 2027 EU Battery Passport fields are populated.'),
                                ),
                              ),
                            ],
                          ],
                        ),
            ),
          ],
        ),
      ),
    );
  }
}

class _KpiChip extends StatelessWidget {
  const _KpiChip({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 6),
        decoration: BoxDecoration(
          color: AvizaaColors.surfaceAlt,
          borderRadius: BorderRadius.circular(10),
        ),
        child: Column(
          children: [
            Text(value, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
            const SizedBox(height: 2),
            Text(label, style: const TextStyle(fontSize: 10.5, color: AvizaaColors.textMuted)),
          ],
        ),
      ),
    );
  }
}

class _GapRowCard extends StatelessWidget {
  const _GapRowCard({required this.item});

  final ComplianceGapItem item;

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: ListTile(
        dense: true,
        leading: CircleAvatar(
          radius: 16,
          backgroundColor: AvizaaColors.goldSoft,
          child: Text(
            '#${item.pointNumber}',
            style: const TextStyle(
              fontSize: 10.5,
              fontWeight: FontWeight.w700,
              color: AvizaaColors.gold,
            ),
          ),
        ),
        title: Text(item.label, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
        subtitle: Text(item.reason, style: const TextStyle(fontSize: 11.5)),
      ),
    );
  }
}
