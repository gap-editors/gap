import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// Mark startup complete so compat.js stops treating later errors as startup failures.
window.__GAP_APP_READY__ = true;
const compatScreen = document.getElementById('gap-compat-screen');
if (compatScreen) compatScreen.parentNode?.removeChild(compatScreen);
