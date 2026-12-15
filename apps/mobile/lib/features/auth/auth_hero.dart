import 'package:flutter/material.dart';

import '../../core/theme/app_theme.dart';
import '../../core/widgets/garden.dart';
import '../../core/widgets/motion.dart';

/// The green top of the sign-in and first-run screens: the garden's gradient with
/// its leaves rocking behind, a rounded bottom, and whatever [child] puts on it.
/// Same look as the home screens' GardenHeader, so the app reads as one place from
/// its very first screen.
class AuthHero extends StatelessWidget {
  const AuthHero({super.key, required this.child, this.brand = kDefaultBrandColor, this.bottomPadding = 40});

  final Widget child;
  final Color brand;
  final double bottomPadding;

  @override
  Widget build(BuildContext context) {
    final top = MediaQuery.of(context).padding.top;
    return ClipRRect(
      borderRadius: const BorderRadius.vertical(bottom: Radius.circular(36)),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 400),
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: AlignmentDirectional.topStart,
            end: AlignmentDirectional.bottomEnd,
            colors: [Color.lerp(brand, Colors.black, 0.42)!, brand, Color.lerp(brand, kGold, 0.22)!],
            stops: const [0, 0.62, 1],
          ),
        ),
        child: Stack(children: [
          const Positioned.fill(child: DriftingLeaves()),
          SizedBox(
            width: double.infinity,
            child: Padding(
              padding: EdgeInsets.fromLTRB(24, top + 18, 24, bottomPadding),
              child: child,
            ),
          ),
        ]),
      ),
    );
  }
}

/// The app's mark (or the center's own, once it is known) in a white rounded tile.
class AuthLogo extends StatelessWidget {
  const AuthLogo({super.key, required this.child, this.size = 84});

  final Widget child;
  final double size;

  @override
  Widget build(BuildContext context) => GrowIn(
        rise: 16,
        duration: const Duration(milliseconds: 620),
        child: Container(
          width: size,
          height: size,
          padding: const EdgeInsets.all(6),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(size / 3.4),
            boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.12), blurRadius: 18, offset: const Offset(0, 6))],
          ),
          child: ClipRRect(borderRadius: BorderRadius.circular(size / 4.2), child: child),
        ),
      );
}
