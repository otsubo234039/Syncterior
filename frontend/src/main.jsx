import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/app';
import { configureAuth, getIdToken } from './app/auth';
import { setAuthTokenProvider } from './features/room-planner/api/room-api';
import './app/styles.css';

configureAuth();
setAuthTokenProvider(getIdToken);

createRoot(document.getElementById('root')).render(<App />);
