// ログイン(Cognito + Amplify v6)
// メール+パスワードはアプリのログイン画面の中で Cognito に問い合わせる。
// Google は Google の画面へ移動して戻ってくる(戻り先は /planner)。
// 環境変数が未設定の環境(自動テストなど)では何もせず、今までどおりデモの動きになる。
import { useEffect, useState } from 'react';
import { Amplify } from 'aws-amplify';
import {
  autoSignIn,
  confirmResetPassword,
  confirmSignUp,
  fetchAuthSession,
  resendSignUpCode,
  resetPassword,
  signIn,
  signInWithRedirect,
  signOut,
  signUp,
} from 'aws-amplify/auth';
import 'aws-amplify/auth/enable-oauth-listener';
import { Hub } from 'aws-amplify/utils';

const env = import.meta.env ?? {};
const userPoolId = env.VITE_COGNITO_USER_POOL_ID;
const userPoolClientId = env.VITE_COGNITO_CLIENT_ID;
const domain = env.VITE_COGNITO_DOMAIN;

export const authConfigured = Boolean(userPoolId && userPoolClientId && domain);

// Google ログイン後に戻る場所と、ログアウト後に戻る場所(どちらも Cognito に登録済み)
const PLANNER_PATH = '/planner';
const SIGN_OUT_PATH = '/';

export function configureAuth() {
  if (!authConfigured) return;
  const back = `${window.location.origin}${PLANNER_PATH}`;
  // トップページは末尾の / なしで Cognito に登録してある
  const afterSignOut = window.location.origin;
  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId,
        userPoolClientId,
        loginWith: {
          email: true,
          oauth: {
            domain,
            scopes: ['email', 'openid', 'profile'],
            redirectSignIn: [back],
            redirectSignOut: [afterSignOut],
            responseType: 'code',
          },
        },
      },
    },
  });

  // Google ログイン前に開いていた共有リンク(?room=...)に戻す
  Hub.listen('auth', ({ payload }) => {
    if (payload.event !== 'customOAuthState') return;
    const search = payload.data;
    if (typeof search === 'string' && search.startsWith('?') && window.location.search !== search) {
      window.location.replace(`${PLANNER_PATH}${search}`);
    }
  });
}

// ---- Cognito のエラーを、画面に出す日本語にする ----
const MESSAGES = {
  NotAuthorizedException: 'メールアドレスまたはパスワードが正しくありません。',
  UserNotFoundException: 'メールアドレスまたはパスワードが正しくありません。',
  UsernameExistsException: 'このメールアドレスはすでに登録されています。ログイン画面からログインしてください。',
  InvalidPasswordException: 'パスワードの条件を満たしていません。8文字以上で、大文字・小文字・数字・記号を含めてください。',
  CodeMismatchException: '確認コードが正しくありません。メールに届いたコードを確認してください。',
  ExpiredCodeException: '確認コードの有効期限が切れています。コードを再送してください。',
  LimitExceededException: '試行回数が多すぎます。しばらく待ってから、もう一度お試しください。',
  TooManyRequestsException: '試行回数が多すぎます。しばらく待ってから、もう一度お試しください。',
  CodeDeliveryFailureException: '確認コードのメールを送れませんでした。メールアドレスを確認してください。',
  InvalidParameterException: '入力内容を確認してください。',
  UserAlreadyAuthenticatedException: 'すでにログインしています。',
  TimeoutError: '応答に時間がかかっています。ページを再読み込みして、もう一度お試しください。',
  NetworkError: 'ログインサーバーに接続できません。接続を確認してください。',
};

export function authErrorMessage(error) {
  return MESSAGES[error?.name] ?? 'うまくいきませんでした。時間をおいて、もう一度お試しください。';
}

// ---- 止まらないための部品 ----

// Google ログインの途中で戻ると、「Google ログイン中」のメモがブラウザに残り、
// メールでのログインがその終わりを待って止まることがある。
// ログイン画面でボタンを押した時点で Google ログインの途中ということはないので、消してよい。
function clearStaleOAuthFlag() {
  const params = new URLSearchParams(window.location.search);
  if (params.has('code') || params.has('error')) return; // Google から戻ってきた直後は消さない
  try {
    const prefix = `CognitoIdentityServiceProvider.${userPoolClientId}.inflightOAuth`;
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith(prefix)) window.localStorage.removeItem(key);
    }
  } catch {
    // localStorage が使えない環境では何もしない
  }
}

// 一定時間で返事がなければ、待つのをやめてエラーにする(ボタンが押せないまま止まらないように)
function withTimeout(promise, ms = 15000) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error('timeout');
      error.name = 'TimeoutError';
      reject(error);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// ---- 画面から呼ぶ処理 ----
// 戻り値の step: 'done'(完了)/ 'confirm'(確認コードの入力が必要)/ 'unsupported'(この画面では扱えない手順)

export async function signInWithEmail(email, password) {
  try {
    clearStaleOAuthFlag();
    const { nextStep } = await withTimeout(signIn({ username: email, password }));
    if (nextStep.signInStep === 'DONE') return { step: 'done' };
    if (nextStep.signInStep === 'CONFIRM_SIGN_UP') {
      await resendSignUpCode({ username: email });
      return { step: 'confirm' };
    }
    return { step: 'unsupported' };
  } catch (error) {
    // すでにログイン中なら、そのまま進めてよい
    if (error?.name === 'UserAlreadyAuthenticatedException') return { step: 'done' };
    throw error;
  }
}

export async function signInWithGoogle() {
  try {
    await signInWithRedirect({ provider: 'Google', customState: window.location.search, options: { prompt: 'SELECT_ACCOUNT' } });
    return { step: 'redirect' };
  } catch (error) {
    // すでにログイン中なら、そのまま進めてよい
    if (error?.name === 'UserAlreadyAuthenticatedException') return { step: 'done' };
    throw error;
  }
}

export async function registerWithEmail(email, password) {
  clearStaleOAuthFlag();
  const { nextStep } = await withTimeout(signUp({
    username: email,
    password,
    options: { userAttributes: { email }, autoSignIn: true },
  }));
  return { step: nextStep.signUpStep === 'CONFIRM_SIGN_UP' ? 'confirm' : 'done' };
}

// 確認コードを入れて登録を終え、そのままログインする
export async function confirmRegistration(email, code, password) {
  const { nextStep } = await withTimeout(confirmSignUp({ username: email, confirmationCode: code }));
  if (nextStep.signUpStep === 'COMPLETE_AUTO_SIGN_IN') {
    try {
      await withTimeout(autoSignIn());
      return { step: 'done' };
    } catch {
      // 自動ログインできなかったときは、覚えているパスワードでログインし直す
    }
  }
  if (password) return signInWithEmail(email, password);
  return { step: 'signin' };
}

export async function resendRegistrationCode(email) {
  await withTimeout(resendSignUpCode({ username: email }));
}

export async function requestPasswordReset(email) {
  clearStaleOAuthFlag();
  await withTimeout(resetPassword({ username: email }));
}

export async function confirmPasswordReset(email, code, newPassword) {
  await withTimeout(confirmResetPassword({ username: email, confirmationCode: code, newPassword }));
}

// API に付ける ID トークン。ログインしていなければ undefined
export async function getIdToken() {
  if (!authConfigured) return undefined;
  try {
    const session = await fetchAuthSession();
    return session.tokens?.idToken?.toString();
  } catch {
    return undefined;
  }
}

// 画面で使うログイン状態
export function useAuth() {
  const [ready, setReady] = useState(!authConfigured);
  const [user, setUser] = useState(null);

  useEffect(() => {
    if (!authConfigured) return undefined;
    let alive = true;
    async function load() {
      try {
        const session = await fetchAuthSession();
        const idToken = session.tokens?.idToken;
        const email = idToken?.payload?.email;
        if (alive) setUser(idToken ? { email: typeof email === 'string' ? email : '' } : null);
      } catch {
        if (alive) setUser(null);
      } finally {
        if (alive) setReady(true);
      }
    }
    load();
    const stop = Hub.listen('auth', ({ payload }) => {
      if (['signedIn', 'signedOut', 'signInWithRedirect', 'tokenRefresh'].includes(payload.event)) load();
    });
    return () => {
      alive = false;
      stop();
    };
  }, []);

  return {
    configured: authConfigured,
    ready,
    user,
    // Google でログインしていた場合は Cognito を通ってトップページへ移動する。
    // メールでログインしていた場合は移動しないので、ここでトップページへ移動する。
    signOut: async () => {
      await signOut();
      window.location.assign(SIGN_OUT_PATH);
    },
  };
}
