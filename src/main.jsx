import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';

const admin = /^\/admin(\/|$)/.test(location.pathname);
// Keep each dynamic import in its own loader so Vite includes the CSS
// dependencies for that route in its production preload list.
async function loadPage() {
  if (admin) {
    return (await import('./admin/Admin.jsx')).default;
  }
  return (await import('./App.jsx')).default;
}
const root = createRoot(document.getElementById('root'));
loadPage().then(App => root.render(<React.StrictMode><App /></React.StrictMode>))
  .catch(() => root.render(<p>Unable to load this page. <a href={location.href}>Reload</a></p>));
