import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import '../models/passport_models.dart';

/// Pluggable storage contract so tests can inject an in-memory store
/// while iOS/Android uses Keychain / EncryptedSharedPreferences.
abstract class SessionStorage {
  Future<AuthSession?> loadSession();
  Future<void> saveSession(AuthSession session);
  Future<void> clearSession();
  Future<String?> loadBaseUrl();
  Future<void> saveBaseUrl(String baseUrl);
}

class SecureSessionStorage implements SessionStorage {
  SecureSessionStorage({FlutterSecureStorage? storage})
      : _storage = storage ?? const FlutterSecureStorage();

  static const _sessionKey = 'avizaa_dpp_session';
  static const _baseUrlKey = 'avizaa_dpp_base_url';

  final FlutterSecureStorage _storage;

  @override
  Future<AuthSession?> loadSession() async {
    final raw = await _storage.read(key: _sessionKey);
    if (raw == null || raw.isEmpty) return null;
    try {
      return AuthSession.fromJson(jsonDecode(raw) as Map<String, dynamic>);
    } catch (_) {
      return null;
    }
  }

  @override
  Future<void> saveSession(AuthSession session) async {
    await _storage.write(key: _sessionKey, value: jsonEncode(session.toJson()));
  }

  @override
  Future<void> clearSession() async {
    await _storage.delete(key: _sessionKey);
  }

  @override
  Future<String?> loadBaseUrl() => _storage.read(key: _baseUrlKey);

  @override
  Future<void> saveBaseUrl(String baseUrl) =>
      _storage.write(key: _baseUrlKey, value: baseUrl);
}

class InMemorySessionStorage implements SessionStorage {
  AuthSession? _session;
  String? _baseUrl;

  @override
  Future<AuthSession?> loadSession() async => _session;

  @override
  Future<void> saveSession(AuthSession session) async => _session = session;

  @override
  Future<void> clearSession() async => _session = null;

  @override
  Future<String?> loadBaseUrl() async => _baseUrl;

  @override
  Future<void> saveBaseUrl(String baseUrl) async => _baseUrl = baseUrl;
}
