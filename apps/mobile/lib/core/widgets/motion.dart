import 'dart:math' as math;

import 'package:flutter/material.dart';

// The garden's motion: things sprout into place (rise a little, open up, fade in),
// leaves sway in a slow breeze, numbers and rings grow to their value, and a good
// moment sends a few leaves up. Short and quiet; everything stands still when the
// device asks for reduced motion.

/// The device asked for reduced motion (or animations are off).
bool motionOff(BuildContext context) => MediaQuery.maybeDisableAnimationsOf(context) ?? false;

const _sprout = Cubic(0.2, 0.7, 0.2, 1);

/// Sprouts its child into place once, when it first appears: a small rise, a slight
/// opening up and a fade. [delay] staggers a group (see [GrowIn.stagger]).
class GrowIn extends StatefulWidget {
  const GrowIn({super.key, required this.child, this.delay = Duration.zero, this.duration = const Duration(milliseconds: 460), this.rise = 14});

  final Widget child;
  final Duration delay;
  final Duration duration;
  final double rise;

  /// The delay of the [index]th item of a group: 45 ms apart, the first eight only
  /// (a long list does not keep the last items waiting).
  static Duration stagger(int index, {int stepMs = 45, int max = 8}) => Duration(milliseconds: math.min(index, max) * stepMs);

  @override
  State<GrowIn> createState() => _GrowInState();
}

class _GrowInState extends State<GrowIn> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: widget.duration);
  late final Animation<double> _t = CurvedAnimation(parent: _c, curve: _sprout);
  bool _started = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    if (motionOff(context)) {
      _c.value = 1;
    } else if (widget.delay == Duration.zero) {
      _c.forward();
    } else {
      Future.delayed(widget.delay, () {
        if (mounted) _c.forward();
      });
    }
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
        animation: _t,
        child: widget.child,
        builder: (context, child) {
          final v = _t.value;
          return Opacity(
            opacity: v.clamp(0, 1).toDouble(),
            child: Transform.translate(
              offset: Offset(0, (1 - v) * widget.rise),
              child: Transform.scale(scale: 0.97 + 0.03 * v, alignment: Alignment.bottomCenter, child: child),
            ),
          );
        },
      );
}

/// A leaf in a slow breeze: rocks its child a few degrees back and forth, forever.
class Sway extends StatefulWidget {
  const Sway({super.key, required this.child, this.degrees = 4, this.period = const Duration(milliseconds: 4200), this.alignment = Alignment.bottomCenter});

  final Widget child;
  final double degrees;
  final Duration period;
  final Alignment alignment;

  @override
  State<Sway> createState() => _SwayState();
}

class _SwayState extends State<Sway> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: widget.period);

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (motionOff(context)) {
      _c.stop();
    } else if (!_c.isAnimating) {
      _c.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
        animation: _c,
        child: widget.child,
        builder: (context, child) {
          final a = Curves.easeInOutSine.transform(_c.value) * 2 - 1; // -1..1
          return Transform.rotate(angle: a * widget.degrees * math.pi / 180, alignment: widget.alignment, child: child);
        },
      );
}

/// A whole number that grows up to its value (and from the old value to a new one).
/// Text that is not a plain number is shown as it is.
class CountUp extends StatelessWidget {
  const CountUp(this.text, {super.key, this.style, this.maxLines, this.overflow});

  final String text;
  final TextStyle? style;
  final int? maxLines;
  final TextOverflow? overflow;

  @override
  Widget build(BuildContext context) {
    final n = int.tryParse(text);
    if (n == null || n <= 0 || motionOff(context)) return Text(text, style: style, maxLines: maxLines, overflow: overflow);
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: n.toDouble()),
      duration: Duration(milliseconds: 500 + math.min(n, 60) * 12),
      curve: Curves.easeOutCubic,
      builder: (context, v, _) => Text('${v.round()}', style: style, maxLines: maxLines, overflow: overflow),
    );
  }
}

/// The garden's "please wait", the same seedling as the website (seedling-loader.tsx,
/// globals.css): a stem grows, a leaf opens on the left, one on the right and a gold one
/// on top, then it all fades and grows again - in place of a spinner where a page loads.
class SproutLoader extends StatefulWidget {
  const SproutLoader({super.key, this.size = 56, this.color});

  final double size;
  final Color? color;

  @override
  State<SproutLoader> createState() => _SproutLoaderState();
}

class _SproutLoaderState extends State<SproutLoader> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 2400));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (motionOff(context)) {
      _c.stop();
      _c.value = 0.6; // reduced motion: the grown seedling, still
    } else if (!_c.isAnimating) {
      _c.repeat();
    }
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Semantics(
        label: MaterialLocalizations.of(context).refreshIndicatorSemanticLabel,
        child: SizedBox.square(
          dimension: widget.size,
          child: CustomPaint(
            painter: _SproutPainter(_c, widget.color ?? Theme.of(context).colorScheme.primary, still: motionOff(context)),
          ),
        ),
      );
}

/// A whole page loading: the seedling in the middle (the website's loading.tsx).
class PageLoader extends StatelessWidget {
  const PageLoader({super.key});

  @override
  Widget build(BuildContext context) => const Center(child: SproutLoader());
}

class _SproutPainter extends CustomPainter {
  _SproutPainter(this.anim, this.color, {this.still = false}) : super(repaint: anim);

  final Animation<double> anim;
  final Color color;
  final bool still;

  static const _gold = Color(0xFFD4A24C);
  static const _back = Cubic(0.34, 1.56, 0.64, 1); // the leaves' little overshoot
  static const _grow = Cubic(0.2, 0.7, 0.2, 1);

  // the website's paths, on its 40 x 40 box
  static final _left = Path()
    ..moveTo(20, 28)
    ..cubicTo(14, 28, 10, 25, 9, 20)
    ..cubicTo(14, 20, 18, 23, 20, 28)
    ..close();
  static final _right = Path()
    ..moveTo(20, 21)
    ..cubicTo(26, 21, 30, 18, 31, 13)
    ..cubicTo(26, 13, 22, 16, 20, 21)
    ..close();
  static final _top = Path()
    ..moveTo(20, 13)
    ..cubicTo(17, 10, 17, 5, 20, 2)
    ..cubicTo(23, 5, 23, 10, 20, 13)
    ..close();

  /// One leaf's scale and opacity at time [t] of its own 2.4 s cycle (keyframes seedling-leaf).
  static (double, double) _leaf(double t) {
    if (t < 0.25) return (_back.transform(t / 0.25), 1);
    if (t < 0.70) return (1, 1);
    if (t < 0.80) return (1, 1 - (t - 0.70) / 0.10);
    return (1, 0);
  }

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / 40, size.height / 40);
    final t = anim.value;

    // the stem draws itself upward (keyframes seedling-stem)
    final grown = still ? 1.0 : (t < 0.35 ? _grow.transform(t / 0.35) : 1.0);
    final stemAlpha = still || t < 0.85 ? 1.0 : 1 - (t - 0.85) / 0.15;
    canvas.drawLine(
      const Offset(20, 37),
      Offset(20, 37 - 25 * grown),
      Paint()
        ..color = color.withValues(alpha: stemAlpha)
        ..strokeWidth = 2.4
        ..strokeCap = StrokeCap.round,
    );

    // each leaf opens from where it meets the stem, a little after the one below it
    for (final (path, origin, paintColor, delay) in [
      (_left, const Offset(20, 28), color, 0.35),
      (_right, const Offset(20, 21), color.withValues(alpha: 0.85), 0.6),
      (_top, const Offset(20, 13), _gold, 0.85),
    ]) {
      final (scale, alpha) = still ? (1.0, 1.0) : _leaf(((t * 2.4 - delay) / 2.4) % 1.0);
      if (scale <= 0 || alpha <= 0) continue;
      canvas.save();
      canvas.translate(origin.dx, origin.dy);
      canvas.scale(scale);
      canvas.translate(-origin.dx, -origin.dy);
      canvas.drawPath(path, Paint()..color = paintColor.withValues(alpha: paintColor.a * alpha));
      canvas.restore();
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _SproutPainter old) => old.color != color || old.still != still;
}

/// A short burst of leaves rising from [origin] (or the middle of the screen) and
/// fading: for a good moment - a recitation sent, a test recorded, a serd approved.
void celebrateWithLeaves(BuildContext context, {Offset? origin, Color? color}) {
  if (motionOff(context)) return;
  final overlay = Overlay.maybeOf(context, rootOverlay: true);
  if (overlay == null) return;
  final size = MediaQuery.sizeOf(context);
  final from = origin ?? Offset(size.width / 2, size.height * 0.62);
  final tint = color ?? Theme.of(context).colorScheme.primary;
  late OverlayEntry entry;
  entry = OverlayEntry(builder: (_) => IgnorePointer(child: _LeafBurst(origin: from, color: tint, onDone: () => entry.remove())));
  overlay.insert(entry);
}

class _LeafBurst extends StatefulWidget {
  const _LeafBurst({required this.origin, required this.color, required this.onDone});

  final Offset origin;
  final Color color;
  final VoidCallback onDone;

  @override
  State<_LeafBurst> createState() => _LeafBurstState();
}

class _LeafBurstState extends State<_LeafBurst> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1500))
    ..addStatusListener((s) {
      if (s == AnimationStatus.completed) widget.onDone();
    })
    ..forward();

  // each leaf: direction, distance, spin, size, colour mix (fixed seed: the same pleasant spread every time)
  late final List<_Leaf> _leaves = () {
    final r = math.Random(7);
    return [
      for (var i = 0; i < 14; i++)
        _Leaf(
          angle: -math.pi / 2 + (r.nextDouble() - 0.5) * math.pi * 1.1,
          distance: 90 + r.nextDouble() * 120,
          spin: (r.nextDouble() - 0.5) * 5,
          size: 9 + r.nextDouble() * 9,
          gold: i % 4 == 0,
          delay: r.nextDouble() * 0.18,
        ),
    ];
  }();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => CustomPaint(
        size: Size.infinite,
        painter: _LeafBurstPainter(_c, _leaves, widget.origin, widget.color),
      );
}

class _Leaf {
  const _Leaf({required this.angle, required this.distance, required this.spin, required this.size, required this.gold, required this.delay});
  final double angle, distance, spin, size, delay;
  final bool gold;
}

class _LeafBurstPainter extends CustomPainter {
  _LeafBurstPainter(this.anim, this.leaves, this.origin, this.color) : super(repaint: anim);

  final Animation<double> anim;
  final List<_Leaf> leaves;
  final Offset origin;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    for (final l in leaves) {
      final t = ((anim.value - l.delay) / (1 - l.delay)).clamp(0.0, 1.0);
      if (t <= 0) continue;
      final out = Curves.easeOutCubic.transform(t);
      // out along its direction, then drifting down a little as it settles
      final p = origin + Offset(math.cos(l.angle), math.sin(l.angle)) * (l.distance * out) + Offset(math.sin(t * 6 + l.spin) * 8, t * t * 40);
      final opacity = t < 0.15 ? t / 0.15 : (1 - (t - 0.55) / 0.45).clamp(0.0, 1.0);
      final paint = Paint()..color = (l.gold ? const Color(0xFFD4A24C) : color).withValues(alpha: 0.85 * opacity);
      canvas.save();
      canvas.translate(p.dx, p.dy);
      canvas.rotate(l.angle + l.spin * t);
      final s = l.size * (0.6 + 0.4 * out);
      final leaf = Path()
        ..moveTo(-s, 0)
        ..quadraticBezierTo(0, -s * 0.62, s, 0)
        ..quadraticBezierTo(0, s * 0.62, -s, 0);
      canvas.drawPath(leaf, paint);
      canvas.drawLine(Offset(-s, 0), Offset(s * 0.8, 0), Paint()
        ..color = Colors.white.withValues(alpha: 0.45 * opacity)
        ..strokeWidth = 0.8);
      canvas.restore();
    }
  }

  @override
  bool shouldRepaint(covariant _LeafBurstPainter old) => false;
}
