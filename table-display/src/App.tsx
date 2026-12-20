import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { DisplayPage } from "./pages/DisplayPage.tsx";
import { SetupPage } from "./pages/SetupPage.tsx";

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<DisplayPage />} />
        <Route path="/setup" element={<SetupPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
