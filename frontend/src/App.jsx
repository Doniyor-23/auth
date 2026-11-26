import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider, LoginPage, ProtectedRoute, PublicOnlyRoute, RegisterPage, VerifyEmailPage, useAuth } from './auth';

function Home() {
  const { user, logout } = useAuth();
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow">
        <h1 className="text-2xl font-semibold text-gray-900">Salom, {user.name}! 👋</h1>
        <p className="mt-1 text-gray-600">{user.email}</p>
        <p className="mt-4 text-sm text-gray-500">
          60 soniya hech narsa qilmasangiz, avtomatik logout bo'lasiz.
        </p>
        <button onClick={logout} className="mt-6 rounded-lg bg-blue-600 px-5 py-2 font-medium text-white hover:bg-blue-700">
          Logout
        </button>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route element={<PublicOnlyRoute />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
          </Route>
          <Route path="/verify-email" element={<VerifyEmailPage />} />

          {/* Login talab qiladigan sahifalar shu yerga qo'shiladi */}
          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<Home />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
