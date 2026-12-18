import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppLayout } from '../components/layout/app-layout';
import { MobileRoomPlanner, RoomPlanner } from '../features/room-planner';
import { LandingPage } from './landing';
import { PasswordHelpPage, RegistrationPage } from './account-pages';
import { LoginPage } from './login-page';
import { authErrorMessage, useAuth } from './auth';
import { TripoTestPanel } from '../components/TripoTest';
import { useDeviceType } from '../features/room-planner/hooks/use-device-type';

const PLANNER_PATH = '/planner';
const MOBILE_PLANNER_PATH = '/mobile';
const TRIPO_TEST_PATH = '/tripo-test';
const LOGIN_PATH = '/login';
const REGISTER_PATH = '/register';
const PASSWORD_HELP_PATH = '/forgot-password';

export function App() {
  const auth = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  const leaveGuard = useRef(null);
  const registerLeaveGuard = useCallback(guard => { leaveGuard.current = guard; }, []);
  async function handleSignOut() {
    if (signingOut) return;
    if (leaveGuard.current && !await leaveGuard.current.confirm()) return;
    setSignOutError('');
    setSigningOut(true);
    try {
      await auth.signOut();
    } catch (error) {
      leaveGuard.current?.reset();
      setSignOutError(authErrorMessage(error));
      setSigningOut(false);
    }
  }

  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const isPlannerRoute = path === PLANNER_PATH || path === MOBILE_PLANNER_PATH;
  const { isMobile } = useDeviceType();
  const requestedLayout = new URLSearchParams(window.location.search).get('layout');
  const isMobilePlanner = isPlannerRoute && (
    requestedLayout === 'mobile' ||
    (requestedLayout !== 'desktop' && isMobile)
  );
  const isPlanner = isPlannerRoute && !isMobilePlanner;
  const isTripoTest = path === TRIPO_TEST_PATH;
  const isLogin = path === LOGIN_PATH;
  const isRegister = path === REGISTER_PATH;
  const isPasswordHelp = path === PASSWORD_HELP_PATH;

  useEffect(() => {
    document.title = isMobilePlanner
      ? 'シンクテリア / スマホ版'
      : isPlanner
        ? 'シンクテリア / 3Dレイアウト'
        : isTripoTest
          ? 'Tripo API テスト | シンクテリア'
          : isLogin
            ? 'ログイン | シンクテリア'
            : isRegister
              ? '新規登録 | シンクテリア'
              : isPasswordHelp
                ? 'パスワード再設定 | シンクテリア'
                : 'シンクテリア | みんなで同時に部屋づくり';
  }, [isPlanner, isMobilePlanner, isTripoTest, isLogin, isRegister, isPasswordHelp]);

  if (isPlanner) {
    return <AppLayout accountReady={auth.ready} user={auth.user} signingOut={signingOut}
      signOutError={signOutError} onSignOut={handleSignOut}><RoomPlanner onLeaveGuardChange={registerLeaveGuard} /></AppLayout>;
  }
    if (isMobilePlanner) {
      return (
        <AppLayout
          mobilePlanner
          accountReady={auth.ready}
          user={auth.user}
          signingOut={signingOut}
          signOutError={signOutError}
          onSignOut={handleSignOut}
        >
          {(headerSlot, authProps) => (
            <MobileRoomPlanner
              headerSlot={headerSlot}
              onLeaveGuardChange={registerLeaveGuard}
              {...authProps}
            />
          )}
        </AppLayout>
      );
    }
  if (isTripoTest) {
    return <AppLayout><TripoTestPanel /></AppLayout>;
  }
  if (isLogin) {
    return <LoginPage />;
  }
  if (isRegister) {
    return <RegistrationPage />;
  }
  if (isPasswordHelp) {
    return <PasswordHelpPage />;
  }
  return <LandingPage />;
}