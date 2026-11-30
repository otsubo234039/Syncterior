import React, { useEffect } from 'react';
import { AppLayout } from '../components/layout/app-layout';
import { RoomPlanner } from '../features/room-planner';
import { LandingPage } from './landing';

const PLANNER_PATH = '/planner';

export function App() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const isPlanner = path === PLANNER_PATH;
  useEffect(() => {
    document.title = isPlanner
      ? 'シンクテリア / 3Dレイアウト'
      : 'シンクテリア | みんなで同時に部屋づくり';
  }, [isPlanner]);
  if (isPlanner) {
    return <AppLayout><RoomPlanner /></AppLayout>;
  }
  return <LandingPage />;
}
