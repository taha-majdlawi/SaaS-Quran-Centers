import 'dart:async';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/supabase/supabase_client.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/org_avatar.dart';
import '../../core/widgets/ui.dart';
import 'auth_hero.dart';
import 'social_auth.dart';
import 'login_repository.dart';
import '../../core/i18n/i18n.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _repository = LoginRepository(AppSupabase.client);
  final _formKey = GlobalKey<FormState>();
  final _centerController = TextEditingController();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();

  Timer? _debounce;
  CenterInfo? _center;
  bool _lookingUp = false;
  bool _centerNotFound = false;
  bool _showPassword = false;
  bool _submitting = false;
  bool _google = false;
  bool _apple = false;
  String? _error;

  bool get _busy => _google || _apple || _submitting;

  @override
  void initState() {
    super.initState();
    _restoreLastCenter();
  }

  Future<void> _restoreLastCenter() async {
    final slug = await _repository.lastCenterSlug();
    if (slug == null || !mounted) return;
    _centerController.text = slug;
    _lookupCenter(slug);
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _centerController.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  void _onCenterChanged(String value) {
    _debounce?.cancel();
    setState(() {
      _center = null;
      _centerNotFound = false;
    });
    if (value.trim().length < 2) return;
    _debounce = Timer(const Duration(milliseconds: 500), () => _lookupCenter(value));
  }

  Future<CenterInfo?> _lookupCenter(String slug) async {
    setState(() => _lookingUp = true);
    try {
      final center = await _repository.findCenter(slug);
      if (!mounted) return center;
      // Ignore a stale answer if the user kept typing.
      if (_centerController.text.trim().toLowerCase() != slug.trim().toLowerCase()) return center;
      setState(() {
        _center = center;
        _centerNotFound = center == null;
      });
      // a center that works in English opens its sign-in in English (same as the web)
      if (center == null) {
        LocaleController.instance.setLoginDefault(null);
      } else {
        unawaited(_repository
            .publicDefaultLanguage(center.slug)
            .then((lang) => mounted && _center?.id == center.id ? LocaleController.instance.setLoginDefault(lang) : null)
            .catchError((_) {}));
      }
      return center;
    } catch (_) {
      return null;
    } finally {
      if (mounted) setState(() => _lookingUp = false);
    }
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    FocusScope.of(context).unfocus();

    setState(() {
      _submitting = true;
      _error = null;
    });

    try {
      if (_centerController.text.trim().isEmpty) {
        await _repository.signInWithEmail(email: _emailController.text, password: _passwordController.text);
        return;
      }
      final center = _center ?? await _lookupCenter(_centerController.text);
      if (center == null) {
        setState(() => _error = tr(context).auth.noCenter);
        return;
      }
      await _repository.signInToCenter(
        center: center,
        identifier: _emailController.text.trim(),
        password: _passwordController.text,
      );
    } on WrongCredentialsException {
      setState(() => _error = tr(context).auth.badLogin);
    } on NotCenterMemberException {
      setState(() => _error = fmt(tr(context).auth.notMember, {'v': _center?.name ?? tr(context).auth.thisCenter}));
    } catch (_) {
      setState(() => _error = tr(context).auth.serverDown);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  // Password reset needs a real inbox and an email link - both are a web
  // job, same as center registration (see onboarding_screen.dart).
  // teachers and admins: Google's own account picker (or Apple's sheet on the iPhone), then the
  // same "staff somewhere" rule as the website
  Future<void> _signInWithGoogle() => _socialSignIn(() => GoogleAuth.signIn(AppSupabase.client), apple: false);

  Future<void> _signInWithApple() => _socialSignIn(() => AppleAuth.signIn(AppSupabase.client), apple: true);

  Future<void> _socialSignIn(Future<SocialOutcome> Function() signIn, {required bool apple}) async {
    setState(() {
      apple ? _apple = true : _google = true;
      _error = null;
    });
    final outcome = await signIn();
    if (!mounted) return;
    final t = tr(context).auth;
    setState(() {
      _google = false;
      _apple = false;
      _error = switch (outcome) {
        SocialNotStaff(:final email) => fmt(apple ? t.appleNotStaff : t.googleNotStaff, {'email': email}),
        SocialFailed() => apple ? t.appleFailed : t.googleFailed,
        _ => null,
      };
    });
  }

  Future<void> _openForgotPassword() async {
    final slug = (_center?.slug ?? _centerController.text).trim().toLowerCase();
    if (slug.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(tr(context).auth.codeFirst)));
      return;
    }
    // a number login has no inbox: the center changes its password
    final id = _emailController.text.trim();
    if (id.isNotEmpty && !id.contains('@')) {
      await showDialog<void>(
        context: context,
        builder: (context) => AlertDialog(
          content: Text(tr(context).auth.numberReset),
          actions: [TextButton(onPressed: () => Navigator.pop(context), child: Text(MaterialLocalizations.of(context).okButtonLabel))],
        ),
      );
      return;
    }
    final uri = Uri.parse('https://$slug.bustan-alquran.com/forgot-password');
    final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!ok && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(tr(context).auth.openFailed)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final brand = _center != null ? parseBrandColor(_center!.primaryColor) : kDefaultBrandColor;
    final t = tr(context).auth;

    return Scaffold(
      backgroundColor: kPageBackground,
      body: SingleChildScrollView(
        padding: EdgeInsets.only(bottom: MediaQuery.of(context).padding.bottom + 24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // the garden's green, then the center's own colour and logo once it is known
            AuthHero(
              brand: brand,
              bottomPadding: 64,
              child: Column(children: [
                AuthLogo(
                  child: _center == null
                      ? Image.asset('assets/brand/icon-source.png', fit: BoxFit.cover)
                      : OrgAvatar(name: _center!.name, logoUrl: _center!.logoUrl, brandColor: _center!.primaryColor, size: 72),
                ),
                const SizedBox(height: 16),
                AnimatedSwitcher(
                  duration: const Duration(milliseconds: 250),
                  child: Text(
                    _center?.name ?? tr(context).common.appName,
                    key: ValueKey(_center?.id),
                    textAlign: TextAlign.center,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: Colors.white, fontSize: 25, fontWeight: FontWeight.w800, height: 1.25),
                  ),
                ),
                const SizedBox(height: 6),
                Text(t.signInTitle,
                    textAlign: TextAlign.center, style: TextStyle(color: Colors.white.withValues(alpha: 0.82), fontSize: 14.5)),
              ]),
            ),
            // the form, on a white card that rises over the green
            Transform.translate(
              offset: const Offset(0, -40),
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 460),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: GrowIn(
                      rise: 24,
                      child: Container(
                        padding: const EdgeInsets.fromLTRB(18, 20, 18, 18),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(24),
                          boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.07), blurRadius: 24, offset: const Offset(0, 10))],
                        ),
                        child: Form(
                          key: _formKey,
                          child: AutofillGroup(child: _form(context, brand)),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 32),
              child: Text(t.whoHint, textAlign: TextAlign.center, style: const TextStyle(color: kInkMuted, fontSize: 12.5, height: 1.5)),
            ),
          ],
        ),
      ),
    );
  }

  Widget _form(BuildContext context, Color brand) {
    final t = tr(context).auth;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (_error != null) ...[MessageBanner(message: _error!), const SizedBox(height: 4)],
        _StepTitle(number: 1, label: t.step1, brand: brand, done: _center != null),
        const SizedBox(height: 10),
        TextFormField(
          controller: _centerController,
          onChanged: _onCenterChanged,
          textInputAction: TextInputAction.next,
          keyboardType: TextInputType.url,
          autocorrect: false,
          textDirection: TextDirection.ltr,
          decoration: InputDecoration(
            labelText: t.centerCode,
            hintText: 'alnoor',
            prefixIcon: const Icon(Icons.location_city_outlined),
            suffixIcon: _lookingUp
                ? const Padding(padding: EdgeInsets.all(10), child: SproutLoader(size: 28))
                : _center != null
                    ? Icon(Icons.check_circle, color: brand)
                    : null,
          ),
          // an email signs in without it
          validator: (v) => (v == null || v.trim().isEmpty) && needsCenterCode(_emailController.text) ? t.enterCode : null,
        ),
        const SizedBox(height: 8),
        AnimatedSwitcher(
          duration: const Duration(milliseconds: 200),
          child: _center != null
              ? Container(
                  key: const ValueKey('found'),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                  decoration: BoxDecoration(color: brand.withValues(alpha: 0.08), borderRadius: BorderRadius.circular(12)),
                  child: Row(children: [
                    Icon(Icons.verified_outlined, color: brand, size: 20),
                    const SizedBox(width: 10),
                    Expanded(child: Text(_center!.name, style: TextStyle(fontWeight: FontWeight.w700, color: brand))),
                  ]),
                )
              : _centerNotFound
                  ? Padding(
                      key: const ValueKey('missing'),
                      padding: const EdgeInsets.symmetric(horizontal: 4),
                      child: Text(t.noCenterShort, style: TextStyle(color: Colors.red.shade700)),
                    )
                  : Padding(
                      key: const ValueKey('hint'),
                      padding: const EdgeInsets.symmetric(horizontal: 4),
                      child: Text(t.codeHint, style: const TextStyle(color: kInkMuted, fontSize: 12.5, height: 1.45)),
                    ),
        ),
        const SizedBox(height: 22),
        _StepTitle(number: 2, label: t.step2, brand: brand),
        const SizedBox(height: 10),
        TextFormField(
          controller: _emailController,
          keyboardType: TextInputType.text,
          textInputAction: TextInputAction.next,
          autocorrect: false,
          autofillHints: const [AutofillHints.username],
          textDirection: TextDirection.ltr,
          decoration: InputDecoration(labelText: t.loginId, prefixIcon: const Icon(Icons.badge_outlined)),
          validator: (v) => (v == null || v.trim().isEmpty) ? t.enterId : null,
        ),
        const SizedBox(height: 12),
        TextFormField(
          controller: _passwordController,
          obscureText: !_showPassword,
          textInputAction: TextInputAction.done,
          autofillHints: const [AutofillHints.password],
          onFieldSubmitted: (_) => _submit(),
          decoration: InputDecoration(
            labelText: t.password,
            prefixIcon: const Icon(Icons.lock_outline),
            suffixIcon: IconButton(
              icon: Icon(_showPassword ? Icons.visibility_off_outlined : Icons.visibility_outlined),
              onPressed: () => setState(() => _showPassword = !_showPassword),
            ),
          ),
          validator: (v) => (v == null || v.isEmpty) ? t.enterPassword : null,
        ),
        Align(
          alignment: AlignmentDirectional.centerEnd,
          child: TextButton(onPressed: _openForgotPassword, child: Text(t.forgot, style: TextStyle(color: brand))),
        ),
        const SizedBox(height: 4),
        FilledButton(
          style: FilledButton.styleFrom(
            backgroundColor: brand,
            minimumSize: const Size.fromHeight(52),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
            textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
          ),
          onPressed: _busy ? null : _submit,
          child: _submitting
              ? const SproutLoader(size: 30, color: Colors.white)
              : Text(_center != null ? fmt(t.signInTo, {'name': _center!.name}) : t.signIn,
                  maxLines: 1, overflow: TextOverflow.ellipsis),
        ),
        if (googleSignInAvailable) ...[
          const SizedBox(height: 14),
          Row(children: [
            const Expanded(child: Divider(color: kHairline)),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 10),
              child: Text(t.googleHint, style: const TextStyle(color: kInkMuted, fontSize: 12)),
            ),
            const Expanded(child: Divider(color: kHairline)),
          ]),
          const SizedBox(height: 10),
          if (appleSignInAvailable) ...[
            OutlinedButton.icon(
              style: OutlinedButton.styleFrom(
                backgroundColor: Colors.black,
                minimumSize: const Size.fromHeight(50),
                side: BorderSide.none,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
              ),
              onPressed: _busy ? null : _signInWithApple,
              icon: _apple ? const SproutLoader(size: 22, color: Colors.white) : const Icon(Icons.apple, color: Colors.white, size: 24),
              label: Text(t.apple, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600)),
            ),
            const SizedBox(height: 10),
          ],
          OutlinedButton.icon(
            style: OutlinedButton.styleFrom(
              minimumSize: const Size.fromHeight(50),
              side: const BorderSide(color: kHairline),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
            ),
            onPressed: _busy ? null : _signInWithGoogle,
            icon: _google
                ? const SproutLoader(size: 22)
                : const Text('G', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 18, color: Color(0xFF4285F4))),
            label: Text(t.google, style: const TextStyle(color: kInk)),
          ),
        ],
      ],
    );
  }
}

/// "1. The center" / "2. Your account", with the number in a small round badge
/// that turns into a tick once that step is done.
class _StepTitle extends StatelessWidget {
  const _StepTitle({required this.number, required this.label, required this.brand, this.done = false});

  final int number;
  final String label;
  final Color brand;
  final bool done;

  @override
  Widget build(BuildContext context) {
    // the strings carry their own "١." / "1." - the badge shows it, the title the rest
    final text = label.replaceFirst(RegExp(r'^\s*[0-9٠-٩]+[.\-)]\s*'), '');
    return Row(children: [
      AnimatedContainer(
        duration: const Duration(milliseconds: 250),
        width: 26,
        height: 26,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: done ? brand : brand.withValues(alpha: 0.12), shape: BoxShape.circle),
        child: done
            ? const Icon(Icons.check_rounded, size: 16, color: Colors.white)
            : Text('$number', style: TextStyle(color: brand, fontWeight: FontWeight.w800, fontSize: 13)),
      ),
      const SizedBox(width: 10),
      Expanded(child: Text(text, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15, color: kInk))),
    ]);
  }
}
