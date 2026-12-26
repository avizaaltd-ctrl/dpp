/// Strict Article 77(2) 3-tier access model for EU Battery Passports.
enum AccessTier {
  publicTier('PUBLIC', 'Public'),
  legitimateInterest('LEGITIMATE_INTEREST', 'Legitimate Interest'),
  authorities('AUTHORITIES', 'Authorities');

  const AccessTier(this.wireValue, this.label);
  final String wireValue;
  final String label;

  static AccessTier fromWire(String raw) {
    return AccessTier.values.firstWhere(
      (t) => t.wireValue == raw,
      orElse: () => AccessTier.publicTier,
    );
  }
}

class AuthUser {
  const AuthUser({
    required this.id,
    required this.tenantId,
    required this.email,
    required this.role,
    required this.accessTier,
  });

  final String id;
  final String tenantId;
  final String email;
  final String role;
  final AccessTier accessTier;

  factory AuthUser.fromJson(Map<String, dynamic> json) => AuthUser(
        id: json['id']?.toString() ?? '',
        tenantId: json['tenantId']?.toString() ?? '',
        email: json['email']?.toString() ?? '',
        role: json['role']?.toString() ?? '',
        accessTier: AccessTier.fromWire(json['accessTier']?.toString() ?? 'PUBLIC'),
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'tenantId': tenantId,
        'email': email,
        'role': role,
        'accessTier': accessTier.wireValue,
      };
}

class AuthSession {
  const AuthSession({required this.token, required this.user});

  final String token;
  final AuthUser user;

  factory AuthSession.fromJson(Map<String, dynamic> json) => AuthSession(
        token: json['token']?.toString() ?? '',
        user: AuthUser.fromJson(json['user'] as Map<String, dynamic>),
      );

  Map<String, dynamic> toJson() => {
        'token': token,
        'user': user.toJson(),
      };
}

class PassportSummary {
  const PassportSummary({
    required this.id,
    required this.gtin,
    required this.batchLot,
    required this.serialNumber,
    required this.modelName,
    required this.batteryCategory,
    required this.capacityKwh,
    required this.hasBms,
    required this.batteryStatus,
    required this.gs1Path,
  });

  final String id;
  final String gtin;
  final String batchLot;
  final String serialNumber;
  final String modelName;
  final String batteryCategory;
  final double capacityKwh;
  final bool hasBms;
  final String batteryStatus;
  final String gs1Path;

  factory PassportSummary.fromJson(Map<String, dynamic> json) => PassportSummary(
        id: json['id']?.toString() ?? '',
        gtin: json['gtin']?.toString() ?? '',
        batchLot: json['batchLot']?.toString() ?? '',
        serialNumber: json['serialNumber']?.toString() ?? '',
        modelName: json['modelName']?.toString() ?? 'Unknown Battery',
        batteryCategory: json['batteryCategory']?.toString() ?? 'EV',
        capacityKwh: (json['capacityKwh'] as num?)?.toDouble() ?? 0.0,
        hasBms: json['hasBms'] == true,
        batteryStatus: json['batteryStatus']?.toString() ?? 'original',
        gs1Path: json['gs1Path']?.toString() ?? '',
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'gtin': gtin,
        'batchLot': batchLot,
        'serialNumber': serialNumber,
        'modelName': modelName,
        'batteryCategory': batteryCategory,
        'capacityKwh': capacityKwh,
        'hasBms': hasBms,
        'batteryStatus': batteryStatus,
        'gs1Path': gs1Path,
      };
}

class PassportDataPoint {
  const PassportDataPoint({
    required this.dataPointNumber,
    required this.fieldKey,
    required this.label,
    required this.section,
    required this.accessTier,
    required this.isDormantFeb2027,
    this.value,
    this.unit,
    this.documentUrl,
    this.documentSha256,
  });

  final int dataPointNumber;
  final String fieldKey;
  final String label;
  final String section;
  final AccessTier accessTier;
  final bool isDormantFeb2027;
  final dynamic value;
  final String? unit;
  final String? documentUrl;
  final String? documentSha256;

  String get displayValue {
    if (value == null) return '—';
    final base = value is Map || value is List ? value.toString() : value.toString();
    if (unit != null && unit!.isNotEmpty) return '$base $unit';
    return base;
  }

  /// Extracts a numeric measurement when value is num or numeric string (e.g. "94.5" or "94.5%").
  double? get numericValue {
    if (value is num) return (value as num).toDouble();
    if (value is String) {
      final cleaned = (value as String).replaceAll(RegExp(r'[^0-9.\-]'), '');
      return double.tryParse(cleaned);
    }
    return null;
  }

  factory PassportDataPoint.fromJson(Map<String, dynamic> json) => PassportDataPoint(
        dataPointNumber:
            (json['pointNumber'] as num?)?.toInt() ??
            (json['dataPointNumber'] as num?)?.toInt() ??
            0,
        fieldKey: json['fieldKey']?.toString() ?? json['code']?.toString() ?? '',
        label: json['label']?.toString() ?? '',
        section: json['section']?.toString() ?? 'General',
        accessTier: AccessTier.fromWire(json['accessTier']?.toString() ?? 'PUBLIC'),
        isDormantFeb2027: json['isDormantFeb2027'] == true || json['dormantFeb2027'] == true,
        value: json['value'],
        unit: json['unit']?.toString(),
        documentUrl: json['documentUrl']?.toString(),
        documentSha256:
            json['integritySha256']?.toString() ?? json['documentSha256']?.toString(),
      );

  Map<String, dynamic> toJson() => {
        'dataPointNumber': dataPointNumber,
        'fieldKey': fieldKey,
        'label': label,
        'section': section,
        'accessTier': accessTier.wireValue,
        'isDormantFeb2027': isDormantFeb2027,
        'value': value,
        'unit': unit,
        'documentUrl': documentUrl,
        'documentSha256': documentSha256,
      };
}

class ResolvedPassport {
  const ResolvedPassport({
    required this.passportId,
    required this.passportUid,
    required this.gs1DigitalLink,
    required this.batteryCategory,
    required this.modelName,
    required this.capacityKwh,
    required this.hasBms,
    required this.batteryStatus,
    required this.accessTierGranted,
    required this.restrictedNotice,
    required this.dataPoints,
  });

  final String passportId;
  final String passportUid;
  final String gs1DigitalLink;
  final String batteryCategory;
  final String modelName;
  final double capacityKwh;
  final bool hasBms;
  final String batteryStatus;
  final AccessTier accessTierGranted;
  final String? restrictedNotice;
  final List<PassportDataPoint> dataPoints;

  factory ResolvedPassport.fromJson(Map<String, dynamic> json) {
    final nested = json['passport'] is Map<String, dynamic>
        ? json['passport'] as Map<String, dynamic>
        : json;
    final rawPoints = (json['fields'] as List<dynamic>?) ??
        (json['dataPoints'] as List<dynamic>?) ??
        const [];
    final rawGs1 = json['gs1DigitalLink']?.toString() ?? '';
    final gtin = nested['gtin']?.toString() ?? '';
    final batch = nested['batchLot']?.toString() ?? '';
    final serial = nested['serialNumber']?.toString() ?? '';
    final canonicalGs1 = (gtin.isNotEmpty && batch.isNotEmpty && serial.isNotEmpty)
        ? '/01/$gtin/10/$batch/21/$serial'
        : rawGs1;

    final granted = AccessTier.fromWire(
      json['accessTierGranted']?.toString() ?? 'PUBLIC',
    );
    final notice = json['restrictedNotice']?.toString() ??
        (granted == AccessTier.publicTier && json['restrictedTiersAvailable'] is List
            ? 'Restricted Tier 2 (Repair/Recycling & BMS) and Tier 3 (Authorities) fields are hidden per EU Art. 77(2).'
            : null);

    return ResolvedPassport(
      passportId: nested['id']?.toString() ?? json['passportId']?.toString() ?? '',
      passportUid: nested['uniqueIdentifier']?.toString() ?? json['passportUid']?.toString() ?? '',
      gs1DigitalLink: canonicalGs1,
      batteryCategory: nested['batteryCategory']?.toString() ?? 'EV',
      modelName: nested['modelName']?.toString() ?? 'EU Battery Passport',
      capacityKwh: (nested['capacityKwh'] as num?)?.toDouble() ?? 0.0,
      hasBms: nested['hasBms'] == true,
      batteryStatus: nested['batteryStatus']?.toString() ?? 'original',
      accessTierGranted: granted,
      restrictedNotice: notice,
      dataPoints: rawPoints
          .whereType<Map<String, dynamic>>()
          .map(PassportDataPoint.fromJson)
          .toList(),
    );
  }

  Map<String, dynamic> toJson() => {
        'passportId': passportId,
        'passportUid': passportUid,
        'gs1DigitalLink': gs1DigitalLink,
        'batteryCategory': batteryCategory,
        'modelName': modelName,
        'capacityKwh': capacityKwh,
        'hasBms': hasBms,
        'batteryStatus': batteryStatus,
        'accessTierGranted': accessTierGranted.wireValue,
        'restrictedNotice': restrictedNotice,
        'dataPoints': dataPoints.map((e) => e.toJson()).toList(),
      };
}

class ChatResponsePayload {
  const ChatResponsePayload({
    required this.reply,
    required this.accessTierUsed,
    required this.citations,
    required this.fallbackMode,
  });

  final String reply;
  final AccessTier accessTierUsed;
  final List<String> citations;
  final bool fallbackMode;

  factory ChatResponsePayload.fromJson(Map<String, dynamic> json) => ChatResponsePayload(
        reply: json['reply']?.toString() ?? '',
        accessTierUsed: AccessTier.fromWire(
          json['accessTierUsed']?.toString() ?? 'PUBLIC',
        ),
        citations: ((json['citedPoints'] as List<dynamic>?) ??
                (json['citations'] as List<dynamic>?) ??
                const [])
            .map((e) => e.toString())
            .toList(),
        fallbackMode: json['fallbackMode'] == true,
      );
}

extension AuthUserRoleCapabilities on AuthUser {
  bool get canPushBms => role == 'TENANT_ADMIN' || role == 'TENANT_EDITOR';
  bool get canViewGapReport =>
      role == 'TENANT_ADMIN' || role == 'TENANT_EDITOR' || role == 'AUTHORITIES';
}

class TenantPassportItem {
  const TenantPassportItem({
    required this.id,
    required this.gtin,
    required this.batchLot,
    required this.serialNumber,
    required this.modelName,
    required this.batteryCategory,
    required this.capacityKwh,
    required this.hasBms,
    required this.batteryStatus,
  });

  final String id;
  final String gtin;
  final String batchLot;
  final String serialNumber;
  final String modelName;
  final String batteryCategory;
  final double capacityKwh;
  final bool hasBms;
  final String batteryStatus;

  String get gs1Path => '/01/$gtin/10/$batchLot/21/$serialNumber';

  factory TenantPassportItem.fromJson(Map<String, dynamic> json) => TenantPassportItem(
        id: json['id']?.toString() ?? '',
        gtin: json['gtin']?.toString() ?? '',
        batchLot: json['batchLot']?.toString() ?? '',
        serialNumber: json['serialNumber']?.toString() ?? '',
        modelName: json['modelName']?.toString() ?? 'Unknown Battery',
        batteryCategory: json['batteryCategory']?.toString() ?? 'EV',
        capacityKwh: (json['capacityKwh'] as num?)?.toDouble() ?? 0.0,
        hasBms: json['hasBms'] == true,
        batteryStatus: json['batteryStatus']?.toString() ?? 'original',
      );
}

class ComplianceGapItem {
  const ComplianceGapItem({
    required this.pointNumber,
    required this.code,
    required this.label,
    required this.accessTier,
    required this.reason,
  });

  final int pointNumber;
  final String code;
  final String label;
  final AccessTier accessTier;
  final String reason;

  factory ComplianceGapItem.fromJson(Map<String, dynamic> json) => ComplianceGapItem(
        pointNumber: (json['pointNumber'] as num?)?.toInt() ?? 0,
        code: json['code']?.toString() ?? '',
        label: json['label']?.toString() ?? '',
        accessTier: AccessTier.fromWire(json['accessTier']?.toString() ?? 'PUBLIC'),
        reason: json['reason']?.toString() ?? '',
      );
}

class ComplianceGapReport {
  const ComplianceGapReport({
    required this.regulatoryBaseline,
    required this.deadline,
    required this.readinessScorePercent,
    required this.compliantForFeb2027,
    required this.requiredCount,
    required this.populatedRequiredCount,
    required this.missingMandatoryCount,
    required this.missingBmsCount,
    required this.dormantFeb2027Count,
    required this.missingMandatory,
    required this.missingBmsFields,
  });

  final String regulatoryBaseline;
  final String deadline;
  final double readinessScorePercent;
  final bool compliantForFeb2027;
  final int requiredCount;
  final int populatedRequiredCount;
  final int missingMandatoryCount;
  final int missingBmsCount;
  final int dormantFeb2027Count;
  final List<ComplianceGapItem> missingMandatory;
  final List<ComplianceGapItem> missingBmsFields;

  factory ComplianceGapReport.fromJson(Map<String, dynamic> json) {
    final summary = (json['summary'] as Map<String, dynamic>?) ?? const {};
    List<ComplianceGapItem> parseItems(dynamic raw) => ((raw as List<dynamic>?) ?? const [])
        .whereType<Map<String, dynamic>>()
        .map(ComplianceGapItem.fromJson)
        .toList();

    return ComplianceGapReport(
      regulatoryBaseline: json['regulatoryBaseline']?.toString() ?? 'EU 2023/1542',
      deadline: json['deadline']?.toString() ?? '2027-02-18',
      readinessScorePercent: (json['readinessScorePercent'] as num?)?.toDouble() ?? 0.0,
      compliantForFeb2027: json['compliantForFeb2027'] == true,
      requiredCount: (summary['requiredCount'] as num?)?.toInt() ?? 0,
      populatedRequiredCount: (summary['populatedRequiredCount'] as num?)?.toInt() ?? 0,
      missingMandatoryCount: (summary['missingMandatoryCount'] as num?)?.toInt() ?? 0,
      missingBmsCount: (summary['missingBmsCount'] as num?)?.toInt() ?? 0,
      dormantFeb2027Count: (summary['dormantFeb2027Count'] as num?)?.toInt() ?? 0,
      missingMandatory: parseItems(json['missingMandatory']),
      missingBmsFields: parseItems(json['missingBmsFields']),
    );
  }
}

class BmsTelemetryPayload {
  const BmsTelemetryPayload({
    this.passportId,
    this.gtin,
    this.batchLot,
    this.serialNumber,
    this.socePct,
    this.remainingCapacityAh,
    this.remainingPowerW,
    this.remainingRoundTripEfficiencyPct,
    this.selfDischargeRatePctPerMonth,
    this.ohmicResistanceOhm,
    this.batteryStatus,
    this.chargeDischargeCycles,
    this.avgTempC,
    this.minRecordedC,
    this.maxRecordedC,
    this.currentSocPct,
    this.deepDischargeEvents,
  });

  final String? passportId;
  final String? gtin;
  final String? batchLot;
  final String? serialNumber;
  final double? socePct;
  final double? remainingCapacityAh;
  final double? remainingPowerW;
  final double? remainingRoundTripEfficiencyPct;
  final double? selfDischargeRatePctPerMonth;
  final double? ohmicResistanceOhm;
  final String? batteryStatus;
  final int? chargeDischargeCycles;
  final double? avgTempC;
  final double? minRecordedC;
  final double? maxRecordedC;
  final double? currentSocPct;
  final int? deepDischargeEvents;

  Map<String, dynamic> toJson() {
    final map = <String, dynamic>{};
    if (passportId != null && passportId!.isNotEmpty) map['passportId'] = passportId;
    if (gtin != null && gtin!.isNotEmpty) map['gtin'] = gtin;
    if (batchLot != null && batchLot!.isNotEmpty) map['batchLot'] = batchLot;
    if (serialNumber != null && serialNumber!.isNotEmpty) map['serialNumber'] = serialNumber;
    if (socePct != null) map['socePct'] = socePct;
    if (remainingCapacityAh != null) map['remainingCapacityAh'] = remainingCapacityAh;
    if (remainingPowerW != null) map['remainingPowerW'] = remainingPowerW;
    if (remainingRoundTripEfficiencyPct != null) {
      map['remainingRoundTripEfficiencyPct'] = remainingRoundTripEfficiencyPct;
    }
    if (selfDischargeRatePctPerMonth != null) {
      map['selfDischargeRatePctPerMonth'] = selfDischargeRatePctPerMonth;
    }
    if (ohmicResistanceOhm != null) map['ohmicResistanceOhm'] = ohmicResistanceOhm;
    if (batteryStatus != null && batteryStatus!.isNotEmpty) map['batteryStatus'] = batteryStatus;
    if (chargeDischargeCycles != null) map['chargeDischargeCycles'] = chargeDischargeCycles;
    if (avgTempC != null && minRecordedC != null && maxRecordedC != null) {
      map['operatingEnvironment'] = {
        'avgTempC': avgTempC,
        'minRecordedC': minRecordedC,
        'maxRecordedC': maxRecordedC,
      };
    }
    if (currentSocPct != null) {
      map['stateOfCharge'] = {
        'currentSocPct': currentSocPct,
        'deepDischargeEvents': deepDischargeEvents ?? 0,
      };
    }
    return map;
  }
}

class BmsTelemetryReceipt {
  const BmsTelemetryReceipt({
    required this.passportId,
    required this.gs1Path,
    required this.updatedPoints,
    required this.recordedAt,
    this.gapReport,
  });

  final String passportId;
  final String gs1Path;
  final List<int> updatedPoints;
  final String recordedAt;
  final ComplianceGapReport? gapReport;

  factory BmsTelemetryReceipt.fromJson(Map<String, dynamic> json) => BmsTelemetryReceipt(
        passportId: json['passportId']?.toString() ?? '',
        gs1Path: json['gs1Path']?.toString() ?? '',
        updatedPoints: ((json['updatedPoints'] as List<dynamic>?) ?? const [])
            .map((e) => (e as num).toInt())
            .toList(),
        recordedAt: json['recordedAt']?.toString() ?? '',
        gapReport: json['gapReport'] is Map<String, dynamic>
            ? ComplianceGapReport.fromJson(json['gapReport'] as Map<String, dynamic>)
            : null,
      );
}
