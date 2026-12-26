import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { errorMessage } from '../services/api.js';

const EMAIL = /^\S+@\S+\.\S+$/;

export default function Signup() {
  const { signup } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState(null);
  const [loading, setLoading] = useState(false);

  const validate = () => {
    const e = {};
    if (!form.name.trim()) e.name = 'Name is required';
    if (!EMAIL.test(form.email)) e.email = 'Enter a valid email';
    if (form.password.length < 8) e.password = 'Use at least 8 characters';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  async function onSubmit(e) {
    e.preventDefault();
    setServerError(null);
    if (!validate()) return;
    setLoading(true);
    try {
      await signup({ name: form.name.trim(), email: form.email.trim(), password: form.password });
      navigate('/match/demo', { replace: true });
    } catch (err) {
      setServerError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  const field = (key, label, type = 'text', autoComplete) => (
    <div>
      <label className="label" htmlFor={key}>{label}</label>
      <input id={key} className="input mt-1" type={type} autoComplete={autoComplete} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
      {errors[key] && <p className="mt-1 text-xs text-red-300">{errors[key]}</p>}
    </div>
  );

  return (
    <div className="mx-auto max-w-md">
      <form onSubmit={onSubmit} className="card space-y-4" noValidate>
        <h1 className="text-2xl font-black">Join the crowd</h1>
        {field('name', 'Name', 'text', 'name')}
        {field('email', 'Email', 'email', 'email')}
        {field('password', 'Password', 'password', 'new-password')}
        {serverError && <p className="rounded-xl bg-red-500/10 p-3 text-sm text-red-300" role="alert">{serverError}</p>}
        <button className="btn-lime w-full" disabled={loading}>{loading ? 'Creating account…' : 'Create account'}</button>
        <p className="text-center text-sm text-slate-400">Already have one? <Link className="text-lime" to="/login">Log in</Link></p>
      </form>
    </div>
  );
}
