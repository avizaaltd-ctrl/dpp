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
        dataPointNumber: (json['dataPointNumber'] as num?)?.toInt() ?? 0,
        fieldKey: json['fieldKey']?.toString() ?? '',
        label: json['label']?.toString() ?? '',
        section: json['section']?.toString() ?? 'General',
        accessTier: AccessTier.fromWire(json['accessTier']?.toString() ?? 'PUBLIC'),
        isDormantFeb2027: json['isDormantFeb2027'] == true,
        value: json['value'],
        unit: json['unit']?.toString(),
        documentUrl: json['documentUrl']?.toString(),
        documentSha256: json['documentSha256']?.toString(),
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
    final rawPoints = (json['dataPoints'] as List<dynamic>?) ?? const [];
    return ResolvedPassport(
      passportId: json['passportId']?.toString() ?? '',
      passportUid: json['passportUid']?.toString() ?? '',
      gs1DigitalLink: json['gs1DigitalLink']?.toString() ?? '',
      batteryCategory: json['batteryCategory']?.toString() ?? 'EV',
      modelName: json['modelName']?.toString() ?? 'EU Battery Passport',
      capacityKwh: (json['capacityKwh'] as num?)?.toDouble() ?? 0.0,
      hasBms: json['hasBms'] == true,
      batteryStatus: json['batteryStatus']?.toString() ?? 'original',
      accessTierGranted: AccessTier.fromWire(
        json['accessTierGranted']?.toString() ?? 'PUBLIC',
      ),
      restrictedNotice: json['restrictedNotice']?.toString(),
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
        citations: ((json['citations'] as List<dynamic>?) ?? const [])
            .map((e) => e.toString())
            .toList(),
        fallbackMode: json['fallbackMode'] == true,
      );
}
