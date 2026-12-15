import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/theme/app_theme.dart';
import '../../core/i18n/i18n.dart';
import '../../core/widgets/motion.dart';
import 'auth_hero.dart';

const _signupUrl = 'https://bustan-alquran.com/signup';
const _seenPrefKey = 'onboarding_seen';

/// Whether the animated intro has already played on this device - checked once
/// at startup (see main.dart) and held here for the router's redirect to read
/// synchronously; the screen flips it the moment the person moves on.
class OnboardingGate {
  OnboardingGate(this.seen);

  static Future<OnboardingGate> load() async {
    final prefs = await SharedPreferences.getInstance();
    return OnboardingGate(prefs.getBool(_seenPrefKey) ?? false);
  }

  bool seen;

  Future<void> markSeen() async {
    seen = true;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_seenPrefKey, true);
  }
}

class _Slide {
  const _Slide({required this.icon, required this.title, required this.body});
  final IconData icon;
  final String title;
  final String body;
}

List<_Slide> get _slides => [
  _Slide(
    icon: Icons.menu_book_rounded,
    title: currentStrings.auth.ob1,
    body: currentStrings.auth.ob1Body,
  ),
  _Slide(
    icon: Icons.chat_bubble_rounded,
    title: currentStrings.auth.ob2,
    body: currentStrings.auth.ob2Body,
  ),
  _Slide(
    icon: Icons.emoji_events_rounded,
    title: currentStrings.auth.ob3,
    body: currentStrings.auth.ob3Body,
  ),
];

/// The very first thing a new install shows: three animated slides
/// explaining the app, then a choice between signing in (in the app) and
/// registering a new center (web only - a center is created from the
/// dashboard, not the phone).
class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key, required this.gate});

  final OnboardingGate gate;

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  final _controller = PageController();
  int _page = 0;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _finish(String route) async {
    await widget.gate.markSeen();
    if (mounted) context.go(route);
  }

  Future<void> _openSignup() async {
    await widget.gate.markSeen();
    final ok = await launchUrl(Uri.parse(_signupUrl), mode: LaunchMode.externalApplication);
    if (!mounted) return;
    if (!ok) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(fmt(tr(context).auth.openSignup, {'_signupUrl': _signupUrl}))));
    }
    context.go('/login');
  }

  void _next() {
    if (_page < _slides.length - 1) {
      _controller.nextPage(duration: const Duration(milliseconds: 380), curve: Curves.easeOutCubic);
    } else {
      _finish('/login');
    }
  }

  @override
  Widget build(BuildContext context) {
    const brand = kDefaultBrandColor;
    final isLast = _page == _slides.length - 1;
    final t = tr(context).auth;

    return Scaffold(
      backgroundColor: kPageBackground,
      body: Column(
        children: [
          Expanded(
            child: Stack(children: [
              PageView.builder(
                controller: _controller,
                itemCount: _slides.length,
                onPageChanged: (i) => setState(() => _page = i),
                itemBuilder: (context, i) => _SlideView(slide: _slides[i], index: i),
              ),
              // "skip", white on the green, at the top
              PositionedDirectional(
                top: MediaQuery.of(context).padding.top + 6,
                end: 8,
                child: AnimatedOpacity(
                  duration: const Duration(milliseconds: 200),
                  opacity: isLast ? 0 : 1,
                  child: TextButton(
                    onPressed: isLast ? null : () => _finish('/login'),
                    child: Text(t.skip, style: TextStyle(color: Colors.white.withValues(alpha: 0.9), fontWeight: FontWeight.w600)),
                  ),
                ),
              ),
            ]),
          ),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              for (var i = 0; i < _slides.length; i++)
                AnimatedContainer(
                  duration: const Duration(milliseconds: 250),
                  margin: const EdgeInsets.symmetric(horizontal: 4),
                  width: i == _page ? 24 : 8,
                  height: 8,
                  decoration: BoxDecoration(
                    color: i == _page ? brand : brand.withValues(alpha: 0.2),
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 22),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 24),
            child: Column(children: [
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: _next,
                  style: FilledButton.styleFrom(
                    backgroundColor: brand,
                    minimumSize: const Size.fromHeight(54),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                    textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                  ),
                  child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                    Text(isLast ? t.signInBtn : t.next),
                    const SizedBox(width: 8),
                    Icon(isLast ? Icons.login_rounded : Icons.arrow_forward_rounded, size: 20, textDirection: Directionality.of(context)),
                  ]),
                ),
              ),
              AnimatedSize(
                duration: const Duration(milliseconds: 250),
                child: isLast
                    ? Padding(
                        padding: const EdgeInsets.only(top: 10),
                        child: SizedBox(
                          width: double.infinity,
                          child: OutlinedButton(
                            onPressed: _openSignup,
                            style: OutlinedButton.styleFrom(
                              minimumSize: const Size.fromHeight(50),
                              foregroundColor: brand,
                              side: BorderSide(color: brand.withValues(alpha: 0.35)),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                            ),
                            child: Text(t.registerCenter),
                          ),
                        ),
                      )
                    : const SizedBox(width: double.infinity),
              ),
            ]),
          ),
          SizedBox(height: MediaQuery.of(context).padding.bottom + 20),
        ],
      ),
    );
  }
}

class _SlideView extends StatelessWidget {
  const _SlideView({required this.slide, required this.index});

  final _Slide slide;
  final int index;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        // the picture: the garden's green, rings of light, the icon in a white circle and
        // a few leaves rocking around it
        Expanded(
          flex: 6,
          child: AuthHero(
            bottomPadding: 24,
            child: Center(
              child: TweenAnimationBuilder<double>(
                key: ValueKey(slide.title),
                tween: Tween(begin: 0.75, end: 1),
                duration: const Duration(milliseconds: 650),
                curve: Curves.easeOutBack,
                builder: (context, scale, child) => Transform.scale(scale: scale, child: child),
                child: SizedBox.square(
                  dimension: 230,
                  child: Stack(alignment: Alignment.center, children: [
                    for (final (d, a) in [(230.0, 0.06), (180.0, 0.09), (134.0, 0.14)])
                      Container(width: d, height: d, decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.white.withValues(alpha: a))),
                    Container(
                      width: 104,
                      height: 104,
                      decoration: BoxDecoration(
                        color: Colors.white,
                        shape: BoxShape.circle,
                        boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.18), blurRadius: 24, offset: const Offset(0, 10))],
                      ),
                      child: Icon(slide.icon, size: 50, color: kDefaultBrandColor),
                    ),
                    for (final (x, y, size, deg, gold) in _leaves[index % _leaves.length])
                      Align(
                        alignment: Alignment(x, y),
                        child: Sway(
                          degrees: deg,
                          period: Duration(milliseconds: 3600 + (size * 40).round()),
                          alignment: Alignment.center,
                          child: Icon(Icons.eco_rounded, size: size, color: gold ? kGold : Colors.white.withValues(alpha: 0.75)),
                        ),
                      ),
                  ]),
                ),
              ),
            ),
          ),
        ),
        Expanded(
          flex: 4,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(32, 28, 32, 8),
            child: TweenAnimationBuilder<double>(
              key: ValueKey('${slide.title}-text'),
              tween: Tween(begin: 0, end: 1),
              duration: const Duration(milliseconds: 450),
              builder: (context, t, child) => Opacity(opacity: t, child: Transform.translate(offset: Offset(0, (1 - t) * 14), child: child)),
              child: Column(children: [
                Text(slide.title, textAlign: TextAlign.center, style: const TextStyle(fontSize: 23, fontWeight: FontWeight.w800, color: kInk, height: 1.3)),
                const SizedBox(height: 12),
                Text(slide.body, textAlign: TextAlign.center, style: const TextStyle(fontSize: 15, color: kInkMuted, height: 1.65)),
              ]),
            ),
          ),
        ),
      ],
    );
  }
}

/// Where each slide's leaves sit around the circle: (x, y, size, sway degrees, gold?).
const _leaves = [
  [(-0.78, -0.62, 30.0, 8.0, true), (0.84, -0.2, 22.0, 10.0, false), (0.55, 0.86, 26.0, 7.0, false)],
  [(0.8, -0.7, 28.0, 9.0, false), (-0.88, 0.1, 24.0, 8.0, true), (-0.4, 0.9, 20.0, 11.0, false)],
  [(-0.7, -0.78, 24.0, 10.0, false), (0.86, 0.3, 30.0, 7.0, true), (-0.82, 0.72, 22.0, 9.0, false)],
];
