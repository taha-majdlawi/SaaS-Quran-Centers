import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:crypto/crypto.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:sign_in_with_apple/sign_in_with_apple.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

/// The platform's Google "web" client (Google Cloud -> Google Auth Platform -> Clients -> "Bustan web"),
/// public by design: Google's ID token is issued for it, so Supabase's Google provider accepts it.
const kGoogleWebClientId = '1066589394283-l47fir4t102m9uim3786dgt6p9cp0n4n.apps.googleusercontent.com';

/// The iPhone's own Google client ("Bustan iOS", bundle id). Its reversed form is the URL scheme in
/// ios/Runner/Info.plist, and Supabase's Google provider lists it beside the web client.
const kGoogleIosClientId = '1066589394283-qk1ia1guduca5jcps78ct04e3196qaue.apps.googleusercontent.com';
const _baseUrl = String.fromEnvironment('API_BASE_URL', defaultValue: 'https://bustan-alquran.com');

/// Android: an "Android" client in Google Cloud (package + SHA-1); iPhone: the iOS client above.
/// See docs/GOOGLE_SIGNIN.md.
bool get googleSignInAvailable => Platform.isAndroid || Platform.isIOS;

/// iPhone only: Apple asks for it beside any other sign-in service (App Review 4.8).
bool get appleSignInAvailable => Platform.isIOS;

sealed class SocialOutcome {}

class SocialSignedIn extends SocialOutcome {}

class SocialCancelled extends SocialOutcome {}

/// Not a teacher or admin of any center: signed out again (the web removed a stranger's new account).
class SocialNotStaff extends SocialOutcome {
  SocialNotStaff(this.email);
  final String email;
}

class SocialFailed extends SocialOutcome {}

/// A one-time nonce: the raw value goes to Supabase, its SHA-256 to Google or Apple (in the ID token).
String _newNonce() {
  final random = Random.secure();
  return base64UrlEncode(List<int>.generate(24, (_) => random.nextInt(256)));
}

String _sha256(String value) => sha256.convert(utf8.encode(value)).toString();

/// "Continue with Google" for teachers and admins: Google's own account picker on the phone, its ID
/// token (with a one-time nonce) handed to Supabase, then the web checks the account is staff
/// somewhere (/api/auth/google-check) - the same rule as the website.
class GoogleAuth {
  static bool _initialized = false;
  static String _rawNonce = '';

  static Future<SocialOutcome> signIn(SupabaseClient client) async {
    try {
      final google = GoogleSignIn.instance;
      if (!_initialized) {
        // initialize() is once per app run: its nonce goes with every sign-in of this run
        _rawNonce = _newNonce();
        await google.initialize(
          clientId: Platform.isIOS ? kGoogleIosClientId : null,
          serverClientId: kGoogleWebClientId,
          nonce: _sha256(_rawNonce),
        );
        _initialized = true;
      }
      final account = await google.authenticate();
      final idToken = account.authentication.idToken;
      if (idToken == null) return SocialFailed();
      await client.auth.signInWithIdToken(provider: OAuthProvider.google, idToken: idToken, nonce: _rawNonce);

      final outcome = await _staffOrSignOut(client, account.email);
      if (outcome is SocialNotStaff) await google.signOut();
      return outcome;
    } on GoogleSignInException catch (e) {
      return e.code == GoogleSignInExceptionCode.canceled ? SocialCancelled() : SocialFailed();
    } on AuthException {
      return SocialFailed();
    } on SocketException {
      return SocialFailed();
    }
  }
}

/// "Sign in with Apple" on the iPhone, for teachers and admins: Apple's sheet, its ID token (with a
/// one-time nonce) handed to Supabase (Apple provider, client id = the bundle id), then the same
/// staff check as Google. A hidden ("Hide My Email") address matches no staff account.
class AppleAuth {
  static Future<SocialOutcome> signIn(SupabaseClient client) async {
    try {
      final rawNonce = _newNonce();
      final credential = await SignInWithApple.getAppleIDCredential(
        scopes: [AppleIDAuthorizationScopes.email],
        nonce: _sha256(rawNonce),
      );
      final idToken = credential.identityToken;
      if (idToken == null) return SocialFailed();
      await client.auth.signInWithIdToken(provider: OAuthProvider.apple, idToken: idToken, nonce: rawNonce);
      return await _staffOrSignOut(client, credential.email ?? '');
    } on SignInWithAppleAuthorizationException catch (e) {
      return e.code == AuthorizationErrorCode.canceled ? SocialCancelled() : SocialFailed();
    } on SignInWithAppleException {
      return SocialFailed();
    } on AuthException {
      return SocialFailed();
    } on SocketException {
      return SocialFailed();
    }
  }
}

/// Signed in to Supabase: staff somewhere stays in, anyone else is signed out again.
Future<SocialOutcome> _staffOrSignOut(SupabaseClient client, String fallbackEmail) async {
  final ({bool ok, String? email}) check;
  try {
    check = await _staffCheck(client.auth.currentSession?.accessToken ?? '');
  } catch (_) {
    // unchecked is not in: no session is left behind
    await client.auth.signOut();
    return SocialFailed();
  }
  if (check.ok) return SocialSignedIn();
  final email = check.email ?? client.auth.currentUser?.email ?? fallbackEmail;
  await client.auth.signOut();
  return SocialNotStaff(email);
}

Future<({bool ok, String? email})> _staffCheck(String accessToken) async {
  final http = HttpClient()..connectionTimeout = const Duration(seconds: 20);
  try {
    final request = await http.postUrl(Uri.parse('$_baseUrl/api/auth/google-check'));
    request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $accessToken');
    final response = await request.close();
    final body = jsonDecode(await response.transform(utf8.decoder).join()) as Map<String, dynamic>;
    return (ok: body['ok'] == true, email: body['email'] as String?);
  } finally {
    http.close();
  }
}
