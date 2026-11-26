// Tiny shared bits so the three pages stay consistent. Restyle freely to match your design.
export const Card = ({ title, subtitle, children }) => (
  <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
    <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow">
      <h1 className="text-2xl font-semibold text-gray-900">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-gray-500">{subtitle}</p>}
      <div className="mt-6">{children}</div>
    </div>
  </div>
);

export const Field = ({ label, ...props }) => (
  <label className="block text-sm font-medium text-gray-700">
    {label}
    <input
      {...props}
      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
    />
  </label>
);

export const Button = ({ loading, children, ...props }) => (
  <button
    {...props}
    disabled={loading || props.disabled}
    className="w-full rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-60"
  >
    {loading ? 'Please wait…' : children}
  </button>
);

export const Alert = ({ kind = 'error', children }) =>
  children ? (
    <div
      role="alert"
      className={`mb-4 rounded-lg px-3 py-2 text-sm ${
        kind === 'error' ? 'bg-red-50 text-red-700' : kind === 'info' ? 'bg-amber-50 text-amber-800' : 'bg-green-50 text-green-700'
      }`}
    >
      {children}
    </div>
  ) : null;
