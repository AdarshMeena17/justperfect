import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';

const admin = /^\/admin(\/|$)/.test(location.pathname);
const entry = admin ? import('./admin/Admin.jsx') : import('./App.jsx');
const root = createRoot(document.getElementById('root'));
entry.then(({ default: App }) => root.render(<React.StrictMode><App /></React.StrictMode>))
  .catch(() => root.render(<p>Unable to load this page. <a href={location.href}>Reload</a></p>));
