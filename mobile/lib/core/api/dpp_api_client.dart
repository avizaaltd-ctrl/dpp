import 'dart:convert';
import 'dart:typed_data';
import 'package:http/http.dart' as http;
import '../gs1/gs1_parser.dart';
import '../models/passport_models.dart';

class DppApiException implements Exception {
  const DppApiException(this.message, {this.statusCode});

  final String message;
  final int? statusCode;

  @override
  String toString() => statusCode != null ? 'HTTP $statusCode: $message' : message;
}

class ExportedReportFile {
  const ExportedReportFile({
    required this.bytes,
    required this.filename,
    required this.mimeType,
  });

  final Uint8List bytes;
  final String filename;
  final String mimeType;
}

/// Cross-platform Flutter HTTP client for the Avizaa DPP REST API.
/// Enforces Bearer token injection only when signed in; unauthenticated requests
/// receive strictly PUBLIC tier fields per Regulation (EU) 2023/1542 Art. 77(2).
class DppApiClient {
  DppApiClient({
    required String baseUrl,
    http.Client? httpClient,
    this.getToken,
  })  : _baseUrl = _normalizeBase(baseUrl),
        _http = httpClient ?? http.Client();

  String _baseUrl;
  final http.Client _http;
  final Future<String?> Function()? getToken;

  String get baseUrl => _baseUrl;

  void updateBaseUrl(String newBaseUrl) {
    _baseUrl = _normalizeBase(newBaseUrl);
  }

  static String _normalizeBase(String raw) => raw.trim().replaceFirst(RegExp(r'/+$'), '');

  Future<Map<String, String>> _buildHeaders({
    bool jsonBody = false,
    String accept = 'application/json',
  }) async {
    final headers = <String, String>{
      'Accept': accept,
    };
    if (jsonBody) {
      headers['Content-Type'] = 'application/json';
    }
    final token = await getToken?.call();
    if (token != null && token.isNotEmpty) {
      headers['Authorization'] = 'Bearer $token';
    }
    return headers;
  }

  Map<String, dynamic> _decodeJsonObject(http.Response response) {
    final raw = response.body.trim();
    if (raw.isEmpty) {
      throw DppApiException('Empty server response', statusCode: response.statusCode);
    }
    final decoded = jsonDecode(raw);
    if (decoded is! Map<String, dynamic>) {
      throw DppApiException('Unexpected JSON payload from server', statusCode: response.statusCode);
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      final errMsg = decoded['message']?.toString() ??
          decoded['error']?.toString() ??
          'Request failed (${response.statusCode})';
      throw DppApiException(errMsg, statusCode: response.statusCode);
    }
    return decoded;
  }

  Future<List<PassportSummary>> listPublicPassports() async {
    final res = await _http.get(
      Uri.parse('$_baseUrl/api/v1/public/passports'),
      headers: await _buildHeaders(),
    );
    final payload = _decodeJsonObject(res);
    final rawList = (payload['passports'] as List<dynamic>?) ?? const [];
    return rawList
        .whereType<Map<String, dynamic>>()
        .map(PassportSummary.fromJson)
        .toList();
  }

  Future<List<TenantPassportItem>> listTenantPassports() async {
    final res = await _http.get(
      Uri.parse('$_baseUrl/api/v1/passports'),
      headers: await _buildHeaders(),
    );
    final payload = _decodeJsonObject(res);
    final rawList = (payload['passports'] as List<dynamic>?) ?? const [];
    return rawList
        .whereType<Map<String, dynamic>>()
        .map(TenantPassportItem.fromJson)
        .toList();
  }

  Future<ResolvedPassport> resolveGs1Path(String canonicalPath) async {
    final parsed = Gs1Parser.parse(canonicalPath);
    final normalizedPath =
        parsed?.canonicalPath ?? (canonicalPath.startsWith('/') ? canonicalPath : '/$canonicalPath');
    final res = await _http.get(
      Uri.parse('$_baseUrl$normalizedPath?format=json'),
      headers: await _buildHeaders(),
    );
    return ResolvedPassport.fromJson(_decodeJsonObject(res));
  }

  /// Convenience entrypoint for QR camera & NFC tag scans: parses raw payload and resolves via API.
  Future<ResolvedPassport> resolveScannedPayload(String rawScanPayload) async {
    final parsed = Gs1Parser.parse(rawScanPayload);
    if (parsed == null) {
      throw const DppApiException(
        'Scanned payload is not a valid EU Battery Passport GS1 Digital Link (/01/{gtin}/10/{batch}/21/{serial}).',
      );
    }
    return resolveGs1Path(parsed.canonicalPath);
  }

  Future<AuthSession> login({required String email, required String password}) async {
    final res = await _http.post(
      Uri.parse('$_baseUrl/api/v1/auth/login'),
      headers: await _buildHeaders(jsonBody: true),
      body: jsonEncode({'email': email.trim(), 'password': password}),
    );
    return AuthSession.fromJson(_decodeJsonObject(res));
  }

  Future<ChatResponsePayload> sendRepairChat({
    required String gs1Path,
    required String message,
  }) async {
    final parsed = Gs1Parser.parse(gs1Path);
    if (parsed == null) {
      throw const DppApiException('Invalid GS1 path for Repair & Disposal AI chat.');
    }
    final res = await _http.post(
      Uri.parse(
        '$_baseUrl/api/v1/passports/${Uri.encodeComponent(parsed.gtin)}/${Uri.encodeComponent(parsed.batchLot)}/${Uri.encodeComponent(parsed.serialNumber)}/chat',
      ),
      headers: await _buildHeaders(jsonBody: true),
      body: jsonEncode({'message': message}),
    );
    return ChatResponsePayload.fromJson(_decodeJsonObject(res));
  }

  /// Pushes live BMS State of Health (Points 61–66) & usage telemetry (68–71) for a tenant passport.
  Future<BmsTelemetryReceipt> ingestBmsTelemetry(BmsTelemetryPayload payload) async {
    final res = await _http.post(
      Uri.parse('$_baseUrl/api/v1/bms/telemetry'),
      headers: await _buildHeaders(jsonBody: true),
      body: jsonEncode(payload.toJson()),
    );
    return BmsTelemetryReceipt.fromJson(_decodeJsonObject(res));
  }

  /// Fetches the live Feb 2027 Compliance Gap Report for a persisted passport.
  Future<ComplianceGapReport> getComplianceGapReport(String passportId) async {
    final res = await _http.get(
      Uri.parse('$_baseUrl/api/v1/passports/$passportId/gap-report'),
      headers: await _buildHeaders(),
    );
    final payload = _decodeJsonObject(res);
    return ComplianceGapReport.fromJson(payload['gapReport'] as Map<String, dynamic>);
  }

  /// Downloads the branded EU Readiness Audit Report as PDF or CSV bytes for mobile sharing.
  Future<ExportedReportFile> exportComplianceGapReport(
    String passportId, {
    required String format,
  }) async {
    final fmt = format.toLowerCase() == 'csv' ? 'csv' : 'pdf';
    final mime = fmt == 'csv' ? 'text/csv' : 'application/pdf';
    final res = await _http.get(
      Uri.parse('$_baseUrl/api/v1/passports/$passportId/gap-report/export?format=$fmt'),
      headers: await _buildHeaders(accept: mime),
    );
    if (res.statusCode < 200 || res.statusCode >= 300) {
      String message = 'Export failed (${res.statusCode})';
      try {
        final decoded = jsonDecode(res.body) as Map<String, dynamic>;
        message = decoded['message']?.toString() ?? message;
      } catch (_) {}
      throw DppApiException(message, statusCode: res.statusCode);
    }
    return ExportedReportFile(
      bytes: res.bodyBytes,
      filename: 'avizaa-eu-gap-report-$passportId.$fmt',
      mimeType: mime,
    );
  }

  void dispose() {
    _http.close();
  }
}
