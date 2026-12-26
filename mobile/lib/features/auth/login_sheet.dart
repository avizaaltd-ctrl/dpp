import 'package:material_ui/material_ui.dart';
import '../../core/api/dpp_api_client.dart';
import '../../core/models/passport_models.dart';
import '../../core/theme/avizaa_theme.dart';

class LoginSheet extends StatefulWidget {
  const LoginSheet({
    super.key,
    required this.apiClient,
    required this.onAuthenticated,
  });

  final DppApiClient apiClient;
  final ValueChanged<AuthSession> onAuthenticated;

  @override
  State<LoginSheet> createState() => _LoginSheetState();
}

class _LoginSheetState extends State<LoginSheet> {
  final _emailCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  bool _submitting = false;
  String? _error;

  @override
  void dispose() {
    _emailCtrl.dispose();
    _passwordCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      final session = await widget.apiClient.login(
        email: _emailCtrl.text,
        password: _passwordCtrl.text,
      );
      widget.onAuthenticated(session);
      if (mounted) Navigator.of(context).pop();
    } catch (err) {
      setState(() => _error = err.toString());
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, 20 + bottomInset),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Expanded(
                child: Text(
                  'Stakeholder Sign-In (Art. 77 RBAC)',
                  style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
                ),
              ),
              IconButton(
                onPressed: () => Navigator.of(context).pop(),
                icon: const Icon(Icons.close),
              ),
            ],
          ),
          const Text(
            'Unlocks Legitimate Interest (repair/recycling schematics, BMS health) or Authorities fields.',
            style: TextStyle(fontSize: 12.5, color: AvizaaColors.textSecondary),
          ),
          const SizedBox(height: 14),
          if (_error != null)
            Container(
              padding: const EdgeInsets.all(10),
              margin: const EdgeInsets.only(bottom: 12),
              decoration: BoxDecoration(
                color: AvizaaColors.dangerSoft,
                borderRadius: BorderRadius.circular(8),
              ),
              child: Text(_error!, style: const TextStyle(color: AvizaaColors.danger, fontSize: 12.5)),
            ),
          TextField(
            controller: _emailCtrl,
            keyboardType: TextInputType.emailAddress,
            decoration: const InputDecoration(labelText: 'Email Address'),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _passwordCtrl,
            obscureText: true,
            decoration: const InputDecoration(labelText: 'Password'),
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              ActionChip(
                label: const Text('Manufacturer Admin'),
                onPressed: () {
                  _emailCtrl.text = 'admin@avizaa.com';
                  _passwordCtrl.text = 'AvizaaAdmin!2027';
                },
              ),
              ActionChip(
                label: const Text('Repairer (Tier 2)'),
                onPressed: () {
                  _emailCtrl.text = 'repairer@eurofix.eu';
                  _passwordCtrl.text = 'RepairUser!2027';
                },
              ),
              ActionChip(
                label: const Text('Authority (Tier 3)'),
                onPressed: () {
                  _emailCtrl.text = 'inspector@msa.europa.eu';
                  _passwordCtrl.text = 'Authority!2027';
                },
              ),
            ],
          ),
          const SizedBox(height: 14),
          ElevatedButton(
            onPressed: _submitting ? null : _submit,
            child: _submitting
                ? const SizedBox(
                    height: 18,
                    width: 18,
                    child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                  )
                : const Text('Sign In & Unlock Tier'),
          ),
        ],
      ),
    );
  }
}
