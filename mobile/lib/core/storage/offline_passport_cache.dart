import 'dart:convert';
import 'dart:io';
import 'package:path_provider/path_provider.dart';
import '../models/passport_models.dart';

class CachedPassportEntry {
  const CachedPassportEntry({
    required this.passport,
    required this.cachedAt,
  });

  final ResolvedPassport passport;
  final DateTime cachedAt;

  factory CachedPassportEntry.fromJson(Map<String, dynamic> json) => CachedPassportEntry(
        passport: ResolvedPassport.fromJson(json['passport'] as Map<String, dynamic>),
        cachedAt: DateTime.tryParse(json['cachedAt']?.toString() ?? '') ?? DateTime.now().toUtc(),
      );

  Map<String, dynamic> toJson() => {
        'passport': passport.toJson(),
        'cachedAt': cachedAt.toUtc().toIso8601String(),
      };
}

class CachedDirectoryEntry {
  const CachedDirectoryEntry({
    required this.passports,
    required this.cachedAt,
  });

  final List<PassportSummary> passports;
  final DateTime cachedAt;
}

/// RBAC-aware offline cache for EU Battery Passports.
/// Guarantees Regulation (EU) 2023/1542 Art. 77(2) isolation even offline:
/// - Cache keys include the granted AccessTier.
/// - Requesting a PUBLIC snapshot will NEVER return a LEGITIMATE_INTEREST or AUTHORITIES entry.
/// - Signing out calls [clearRestrictedEntries] to immediately purge Tier 2 & Tier 3 data from disk.
abstract class OfflinePassportCache {
  Future<void> saveDirectory(List<PassportSummary> passports);
  Future<CachedDirectoryEntry?> loadDirectory();

  Future<void> savePassport(ResolvedPassport passport);
  Future<CachedPassportEntry?> loadPassport(
    String gs1Path, {
    required AccessTier allowedTier,
  });

  Future<Set<String>> cachedGs1Paths({required AccessTier allowedTier});
  Future<void> clearRestrictedEntries();
  Future<void> clearAll();
}

int _tierRank(AccessTier tier) => switch (tier) {
      AccessTier.publicTier => 0,
      AccessTier.legitimateInterest => 1,
      AccessTier.authorities => 2,
    };

String _normalizePath(String gs1Path) =>
    gs1Path.trim().startsWith('/') ? gs1Path.trim() : '/${gs1Path.trim()}';

String _entryKey(String gs1Path, AccessTier tier) =>
    '${tier.wireValue}::${_normalizePath(gs1Path)}';

class InMemoryOfflinePassportCache implements OfflinePassportCache {
  CachedDirectoryEntry? _directory;
  final Map<String, CachedPassportEntry> _passports = {};

  @override
  Future<void> saveDirectory(List<PassportSummary> passports) async {
    _directory = CachedDirectoryEntry(
      passports: List<PassportSummary>.unmodifiable(passports),
      cachedAt: DateTime.now().toUtc(),
    );
  }

  @override
  Future<CachedDirectoryEntry?> loadDirectory() async => _directory;

  @override
  Future<void> savePassport(ResolvedPassport passport) async {
    final key = _entryKey(passport.gs1DigitalLink, passport.accessTierGranted);
    _passports[key] = CachedPassportEntry(
      passport: passport,
      cachedAt: DateTime.now().toUtc(),
    );
  }

  @override
  Future<CachedPassportEntry?> loadPassport(
    String gs1Path, {
    required AccessTier allowedTier,
  }) async {
    final norm = _normalizePath(gs1Path);
    // Prefer exact tier match, then fall back to lower authorized tier (e.g. PUBLIC)
    final candidates = AccessTier.values
        .where((t) => _tierRank(t) <= _tierRank(allowedTier))
        .toList()
      ..sort((a, b) => _tierRank(b).compareTo(_tierRank(a)));

    for (final tier in candidates) {
      final entry = _passports[_entryKey(norm, tier)];
      if (entry != null) return entry;
    }
    return null;
  }

  @override
  Future<Set<String>> cachedGs1Paths({required AccessTier allowedTier}) async {
    final maxRank = _tierRank(allowedTier);
    return _passports.values
        .where((e) => _tierRank(e.passport.accessTierGranted) <= maxRank)
        .map((e) => _normalizePath(e.passport.gs1DigitalLink))
        .toSet();
  }

  @override
  Future<void> clearRestrictedEntries() async {
    _passports.removeWhere(
      (_, entry) => entry.passport.accessTierGranted != AccessTier.publicTier,
    );
  }

  @override
  Future<void> clearAll() async {
    _directory = null;
    _passports.clear();
  }
}

/// Persistent JSON file-backed offline cache stored inside the app's private documents folder.
class FileOfflinePassportCache implements OfflinePassportCache {
  FileOfflinePassportCache({Future<Directory> Function()? directoryProvider})
      : _directoryProvider = directoryProvider ?? getApplicationDocumentsDirectory;

  static const _fileName = 'avizaa_dpp_offline_cache_v1.json';
  final Future<Directory> Function() _directoryProvider;

  bool _loaded = false;
  final InMemoryOfflinePassportCache _memory = InMemoryOfflinePassportCache();

  Future<File> _cacheFile() async {
    final dir = await _directoryProvider();
    return File('${dir.path}${Platform.pathSeparator}$_fileName');
  }

  Future<void> _ensureLoaded() async {
    if (_loaded) return;
    _loaded = true;
    try {
      final file = await _cacheFile();
      if (!await file.exists()) return;
      final raw = await file.readAsString();
      if (raw.trim().isEmpty) return;
      final json = jsonDecode(raw) as Map<String, dynamic>;

      final dirJson = json['directory'] as Map<String, dynamic>?;
      if (dirJson != null) {
        final list = ((dirJson['passports'] as List<dynamic>?) ?? const [])
            .whereType<Map<String, dynamic>>()
            .map(PassportSummary.fromJson)
            .toList();
        _memory._directory = CachedDirectoryEntry(
          passports: list,
          cachedAt: DateTime.tryParse(dirJson['cachedAt']?.toString() ?? '') ??
              DateTime.now().toUtc(),
        );
      }

      final passportsMap = json['passports'] as Map<String, dynamic>?;
      if (passportsMap != null) {
        for (final kv in passportsMap.entries) {
          if (kv.value is Map<String, dynamic>) {
            _memory._passports[kv.key] =
                CachedPassportEntry.fromJson(kv.value as Map<String, dynamic>);
          }
        }
      }
    } catch (_) {
      // Ignore corrupt cache and rebuild cleanly on next fetch
    }
  }

  Future<void> _persist() async {
    try {
      final file = await _cacheFile();
      final payload = <String, dynamic>{
        if (_memory._directory != null)
          'directory': {
            'cachedAt': _memory._directory!.cachedAt.toUtc().toIso8601String(),
            'passports': _memory._directory!.passports.map((e) => e.toJson()).toList(),
          },
        'passports': _memory._passports.map((k, v) => MapEntry(k, v.toJson())),
      };
      await file.writeAsString(jsonEncode(payload));
    } catch (_) {
      // Non-fatal if storage is temporarily unavailable
    }
  }

  @override
  Future<void> saveDirectory(List<PassportSummary> passports) async {
    await _ensureLoaded();
    await _memory.saveDirectory(passports);
    await _persist();
  }

  @override
  Future<CachedDirectoryEntry?> loadDirectory() async {
    await _ensureLoaded();
    return _memory.loadDirectory();
  }

  @override
  Future<void> savePassport(ResolvedPassport passport) async {
    await _ensureLoaded();
    await _memory.savePassport(passport);
    await _persist();
  }

  @override
  Future<CachedPassportEntry?> loadPassport(
    String gs1Path, {
    required AccessTier allowedTier,
  }) async {
    await _ensureLoaded();
    return _memory.loadPassport(gs1Path, allowedTier: allowedTier);
  }

  @override
  Future<Set<String>> cachedGs1Paths({required AccessTier allowedTier}) async {
    await _ensureLoaded();
    return _memory.cachedGs1Paths(allowedTier: allowedTier);
  }

  @override
  Future<void> clearRestrictedEntries() async {
    await _ensureLoaded();
    await _memory.clearRestrictedEntries();
    await _persist();
  }

  @override
  Future<void> clearAll() async {
    await _ensureLoaded();
    await _memory.clearAll();
    await _persist();
  }
}
