import 'package:material_ui/material_ui.dart';
import '../../core/api/dpp_api_client.dart';
import '../../core/models/passport_models.dart';
import '../../core/theme/avizaa_theme.dart';

/// Mobile technician sheet to push live BMS State of Health (Points 61–66)
/// and in-use telemetry (Points 67–71) straight into a published passport.
class BmsTelemetrySheet extends StatefulWidget {
  const BmsTelemetrySheet({
    super.key,
    required this.apiClient,
    required this.passportId,
    required this.modelName,
    required this.gs1Path,
    this.initialStatus = 'original',
    this.onIngested,
  });

  final DppApiClient apiClient;
  final String passportId;
  final String modelName;
  final String gs1Path;
  final String initialStatus;
  final ValueChanged<BmsTelemetryReceipt>? onIngested;

  @override
  State<BmsTelemetrySheet> createState() => _BmsTelemetrySheetState();
}

class _BmsTelemetrySheetState extends State<BmsTelemetrySheet> {
  final _soceCtrl = TextEditingController();
  final _remCapCtrl = TextEditingController();
  final _remPowerCtrl = TextEditingController();
  final _remEffCtrl = TextEditingController();
  final _selfDisCtrl = TextEditingController();
  final _ohmicCtrl = TextEditingController();
  final _cyclesCtrl = TextEditingController();
  final _socCtrl = TextEditingController();
  final _avgTempCtrl = TextEditingController();
  final _minTempCtrl = TextEditingController();
  final _maxTempCtrl = TextEditingController();

  late String _batteryStatus;
  bool _submitting = false;
  String? _error;
  BmsTelemetryReceipt? _receipt;

  static const _statusOptions = [
    'original',
    'repurposed',
    'reused',
    'remanufactured',
    'waste',
  ];

  @override
  void initState() {
    super.initState();
    _batteryStatus = _statusOptions.contains(widget.initialStatus)
        ? widget.initialStatus
        : 'original';
  }

  @override
  void dispose() {
    _soceCtrl.dispose();
    _remCapCtrl.dispose();
    _remPowerCtrl.dispose();
    _remEffCtrl.dispose();
    _selfDisCtrl.dispose();
    _ohmicCtrl.dispose();
    _cyclesCtrl.dispose();
    _socCtrl.dispose();
    _avgTempCtrl.dispose();
    _minTempCtrl.dispose();
    _maxTempCtrl.dispose();
    super.dispose();
  }

  void _fillSampleReading() {
    setState(() {
      _soceCtrl.text = '93.4';
      _remCapCtrl.text = '186.8';
      _remPowerCtrl.text = '142000';
      _remEffCtrl.text = '94.2';
      _selfDisCtrl.text = '1.4';
      _ohmicCtrl.text = '0.024';
      _cyclesCtrl.text = '342';
      _socCtrl.text = '78';
      _avgTempCtrl.text = '24.5';
      _minTempCtrl.text = '6.0';
      _maxTempCtrl.text = '39.2';
      _error = null;
    });
  }

  double? _parseDouble(TextEditingController c) {
    final v = c.text.trim();
    return v.isEmpty ? null : double.tryParse(v);
  }

  int? _parseInt(TextEditingController c) {
    final v = c.text.trim();
    return v.isEmpty ? null : int.tryParse(v);
  }

  Future<void> _submit() async {
    setState(() {
      _submitting = true;
      _error = null;
    });

    try {
      final payload = BmsTelemetryPayload(
        passportId: widget.passportId,
        socePct: _parseDouble(_soceCtrl),
        remainingCapacityAh: _parseDouble(_remCapCtrl),
        remainingPowerW: _parseDouble(_remPowerCtrl),
        remainingRoundTripEfficiencyPct: _parseDouble(_remEffCtrl),
        selfDischargeRatePctPerMonth: _parseDouble(_selfDisCtrl),
        ohmicResistanceOhm: _parseDouble(_ohmicCtrl),
        batteryStatus: _batteryStatus,
        chargeDischargeCycles: _parseInt(_cyclesCtrl),
        avgTempC: _parseDouble(_avgTempCtrl),
        minRecordedC: _parseDouble(_minTempCtrl),
        maxRecordedC: _parseDouble(_maxTempCtrl),
        currentSocPct: _parseDouble(_socCtrl),
      );

      final receipt = await widget.apiClient.ingestBmsTelemetry(payload);
      if (mounted) {
        setState(() => _receipt = receipt);
        widget.onIngested?.call(receipt);
      }
    } catch (err) {
      if (mounted) setState(() => _error = err.toString());
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    return SafeArea(
      child: SizedBox(
        height: MediaQuery.of(context).size.height * 0.86,
        child: Padding(
          padding: EdgeInsets.only(bottom: bottomInset),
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
                    const Icon(Icons.monitor_heart_rounded, color: AvizaaColors.emeraldBright),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'Push Live BMS Telemetry',
                            style: TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 15.5),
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
                child: ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            widget.gs1Path,
                            style: const TextStyle(
                              fontFamily: 'monospace',
                              fontSize: 11.5,
                              color: AvizaaColors.textMuted,
                            ),
                          ),
                        ),
                        ActionChip(
                          avatar: const Icon(Icons.bolt_rounded, size: 16, color: AvizaaColors.emerald),
                          label: const Text('Fill Sample BMS'),
                          onPressed: _fillSampleReading,
                        ),
                      ],
                    ),
                    if (_error != null)
                      Container(
                        padding: const EdgeInsets.all(10),
                        margin: const EdgeInsets.only(top: 10),
                        decoration: BoxDecoration(
                          color: AvizaaColors.dangerSoft,
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Text(_error!, style: const TextStyle(color: AvizaaColors.danger, fontSize: 12.5)),
                      ),
                    if (_receipt != null)
                      Container(
                        padding: const EdgeInsets.all(12),
                        margin: const EdgeInsets.only(top: 10),
                        decoration: BoxDecoration(
                          color: AvizaaColors.emeraldSoft,
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text(
                              'BMS Telemetry Synced (BMS_SYNC)',
                              style: TextStyle(
                                fontWeight: FontWeight.w700,
                                color: AvizaaColors.petrolDark,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              'Updated Points: ${_receipt!.updatedPoints.join(', ')}'
                              '${_receipt!.gapReport != null ? ' • Readiness: ${_receipt!.gapReport!.readinessScorePercent.toStringAsFixed(0)}%' : ''}',
                              style: const TextStyle(fontSize: 12.5, color: AvizaaColors.petrolDark),
                            ),
                          ],
                        ),
                      ),
                    const SizedBox(height: 12),
                    const Text(
                      'Mandatory BMS State of Health (Points 61–66)',
                      style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _soceCtrl,
                            keyboardType: const TextInputType.numberWithOptions(decimal: true),
                            decoration: const InputDecoration(labelText: '#61 SOCE (%)'),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: TextField(
                            controller: _remCapCtrl,
                            keyboardType: const TextInputType.numberWithOptions(decimal: true),
                            decoration: const InputDecoration(labelText: '#62 Rem. Cap (Ah)'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _remPowerCtrl,
                            keyboardType: const TextInputType.numberWithOptions(decimal: true),
                            decoration: const InputDecoration(labelText: '#63 Rem. Power (W)'),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: TextField(
                            controller: _remEffCtrl,
                            keyboardType: const TextInputType.numberWithOptions(decimal: true),
                            decoration: const InputDecoration(labelText: '#64 Efficiency (%)'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _selfDisCtrl,
                            keyboardType: const TextInputType.numberWithOptions(decimal: true),
                            decoration: const InputDecoration(labelText: '#65 Self-Dis (%/mo)'),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: TextField(
                            controller: _ohmicCtrl,
                            keyboardType: const TextInputType.numberWithOptions(decimal: true),
                            decoration: const InputDecoration(labelText: '#66 Resistance (Ω)'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    const Text(
                      'Lifecycle Status & In-Use Telemetry (Points 67–71)',
                      style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5),
                    ),
                    const SizedBox(height: 10),
                    DropdownButtonFormField<String>(
                      initialValue: _batteryStatus,
                      decoration: const InputDecoration(labelText: '#67 Battery Status'),
                      items: _statusOptions
                          .map((s) => DropdownMenuItem(value: s, child: Text(s.toUpperCase())))
                          .toList(),
                      onChanged: (v) {
                        if (v != null) setState(() => _batteryStatus = v);
                      },
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _cyclesCtrl,
                            keyboardType: TextInputType.number,
                            decoration: const InputDecoration(labelText: '#68 Full Cycles'),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: TextField(
                            controller: _socCtrl,
                            keyboardType: const TextInputType.numberWithOptions(decimal: true),
                            decoration: const InputDecoration(labelText: '#71 Current SoC (%)'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _avgTempCtrl,
                            keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
                            decoration: const InputDecoration(labelText: '#70 Avg °C'),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: TextField(
                            controller: _minTempCtrl,
                            keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
                            decoration: const InputDecoration(labelText: 'Min °C'),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: TextField(
                            controller: _maxTempCtrl,
                            keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
                            decoration: const InputDecoration(labelText: 'Max °C'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 18),
                    ElevatedButton.icon(
                      onPressed: _submitting ? null : _submit,
                      icon: _submitting
                          ? const SizedBox(
                              height: 16,
                              width: 16,
                              child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                            )
                          : const Icon(Icons.cloud_upload_rounded),
                      label: Text(_submitting ? 'Syncing BMS Telemetry…' : 'Push Live BMS Update'),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
