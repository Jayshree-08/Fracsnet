import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2, ShieldCheck } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

export const RegisterPage: React.FC = () => {
  const { setTokenAndUser } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.register({ full_name: fullName, email, password });
      setTokenAndUser(res.access_token, res.user);
      navigate('/onboarding');
    } catch (err: any) {
      setError(err.message || 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8F6F1] px-4">
      <div className="w-full max-w-md rounded-2xl border border-[#DCE1D5] bg-white p-8 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#3B4A2B] text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <span className="text-lg font-bold text-[#2B3620]">ClariDue</span>
        </div>

        <h1 className="mt-6 text-2xl font-bold text-[#1F241D]">Create your account</h1>
        <p className="mt-1 text-sm text-[#5B6355]">
          Step 1 of preparing your company for fundraising, merger, or acquisition.
        </p>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#3B4A2B]">Full Name</label>
            <input
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Alex Mercer"
              className="mt-1.5 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3.5 py-2.5 text-sm focus:border-[#4B5D38] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3B4A2B]">Work Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alex@company.com"
              className="mt-1.5 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3.5 py-2.5 text-sm focus:border-[#4B5D38] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3B4A2B]">Password (min 6 chars)</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1.5 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3.5 py-2.5 text-sm focus:border-[#4B5D38] focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#3B4A2B] py-2.5 text-sm font-semibold text-white transition hover:bg-[#2B3620] disabled:opacity-60 cursor-pointer"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{loading ? 'Creating account...' : 'Continue to Company Onboarding'}</span>
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-[#5B6355]">
          Already registered?{' '}
          <Link to="/login" className="font-semibold text-[#3B4A2B] hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
};
